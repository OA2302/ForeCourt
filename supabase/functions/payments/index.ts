/**
 * Forecourt payments — the server half.
 *
 * Deploy:   supabase functions deploy payments --no-verify-jwt
 * Secrets:  supabase secrets set PAYSTACK_SECRET_KEY=sk_live_…
 *      or:  supabase secrets set STRIPE_SECRET_KEY=sk_live_… STRIPE_WEBHOOK_SECRET=whsec_…
 * Required before any key is saved: PAYMENT_KEYS_SECRET — any long random
 *           string; locks away the keys dealers and staff paste in. Set it
 *           once and never change it. Keys saved before it existed still open.
 * Required for live checkout: SITE_URL, where a finished checkout returns.
 * Staging only: PAYMENTS_TEST_KEYS=allow lets sandbox keys take and settle
 *           pretend payments. Without it a test key is refused everywhere.
 * Webhook:  point Paystack/Stripe at  <project>.functions.supabase.co/payments
 * Then flip the provider in the Forecourt platform console.
 *
 * Until a key is set the platform stays in simulated mode and never calls this
 * function for checkout at all — which is why the app works end to end with
 * no account.
 *
 * Where the money goes is decided here, per payment, never by the browser:
 *   - a plan (Forecourt's own subscription)      → Forecourt's account
 *   - a dealer paid into their bank              → Forecourt's Paystack, split
 *                                                   straight to their account
 *   - a dealer on their own Paystack/Stripe keys → their account, their keys;
 *                                                   Forecourt never holds it
 *   - a dealer who has set neither               → Forecourt's account, as before
 * Each payment records whose account took it (collected_by), and verifying,
 * refunding and trusting a webhook all use that same account's keys.
 *
 * What arrives here:
 *   { action: "methods", reference }              → which ways this one can be paid
 *   { action: "checkout", reference, returnUrl, method? } → a hosted checkout URL;
 *                                                   method "card" or "transfer"
 *                                                   saveCard: keep it for renewing a plan
 *   …/payments?sweep=<NOTIFY_SWEEP_SECRET>       → the daily renewal run (pg_cron)
 *   { action: "renew_now" }                       → the same run, on demand (staff)
 *   { action: "transfer_account", dealershipId, bankCode?, bankName?, accountNumber,
 *     accountName?, enabled } → where a dealership takes direct bank transfers
 *   { action: "transfer_account_clear", dealershipId } → stop taking them
 *   { action: "checkout", …, inline: true }       → Flutterwave card: the settings for its
 *                                                   popup instead of a URL, when a public key is set
 *   { action: "transfer_start", reference, fresh? } → Flutterwave: a one-time account to
 *                                                   transfer into, shown in Forecourt (no redirect)
 *   { action: "status", reference }               → paid yet? (reads the database only)
 *   { action: "verify", reference }               → settle from the provider's word
 *   { action: "refund", reference }               → refund a settled payment
 *   { action: "payout_banks" }                    → banks a dealer can be paid into
 *   { action: "payout_resolve", bankCode, accountNumber } → the account's name
 *   { action: "payout_bank", dealershipId, bankCode, accountNumber } → paid to that bank
 *   { action: "payout_keys", dealershipId, provider, secretKey, webhookSecret? } → their own keys
 *   { action: "payout_clear", dealershipId }      → back to neither
 *   { action: "platform_keys" }                   → what the platform itself has set (staff)
 *   { action: "platform_keys_save", provider, secretKey, webhookSecret? } → set one (staff)
 *   { action: "platform_keys_clear", provider }   → back to the env variable, or nothing (staff)
 *   a provider webhook POST                       → settle from theirs, unprompted
 *                                                   (…/payments?dealer=<id> for a dealer's own account)
 *
 * The client can never mark a payment paid once a real provider is connected:
 * settle_payment() in Postgres refuses, and only this function holds the
 * service-role key that bypasses it. A webhook is only acted on after its
 * signature is verified against the right secret, and a payment is only
 * settled once the provider itself confirms the amount and currency owed,
 * through a live key: a sandbox key's "success" moves no real money.
 * Settling and refunding are each one transaction in Postgres
 * (settle_verified, finish_refund), so a failure half-way is retried rather
 * than left half-done, and a refund is claimed before it is sent, so two
 * clicks can't send two. A plan is never refunded through here.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const PAYSTACK_KEY = Deno.env.get('PAYSTACK_SECRET_KEY') ?? '';
const STRIPE_KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
// Stripe signs webhooks with a *second*, separate secret handed out when you
// register the endpoint in the Stripe dashboard — not the API key above.
const STRIPE_WEBHOOK_SECRET = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';
const FLUTTERWAVE_KEY = Deno.env.get('FLUTTERWAVE_SECRET_KEY') ?? '';
// Public, and only used to open Flutterwave's card popup over Forecourt.
// Without it a card payment still works, on Flutterwave's own page.
const FLUTTERWAVE_PUBLIC_KEY = Deno.env.get('FLUTTERWAVE_PUBLIC_KEY') ?? '';
// Flutterwave does not sign its webhooks. It sends back, verbatim, whatever
// string you typed into its dashboard, in a verif-hash header — so this is a
// shared password compared in constant time, not a signature.
const FLUTTERWAVE_HASH = Deno.env.get('FLUTTERWAVE_WEBHOOK_HASH') ?? '';
const KEYS_SECRET = (Deno.env.get('PAYMENT_KEYS_SECRET') ?? '').trim();
// A sandbox key takes pretend money, and its "success" must never confirm a
// real order or plan. Allowed only where someone has said so: a staging copy.
const ALLOW_TEST_KEYS = (Deno.env.get('PAYMENTS_TEST_KEYS') ?? '').trim().toLowerCase() === 'allow';
// Paying out into a bank uses Forecourt's own Paystack, which settles in one
// country's currency — Nigeria's, unless Forecourt's Paystack is elsewhere.
const PAYOUT_CURRENCY = (Deno.env.get('PAYSTACK_CURRENCY') || 'NGN').toUpperCase();
const PAYSTACK_COUNTRY: Record<string, string> = { NGN: 'nigeria', GHS: 'ghana', KES: 'kenya', ZAR: 'south africa' };
// Paystack won't take more than this in one payment, in any currency, and
// Pay with Transfer is the same ceiling with a floor of 100.
const PAYSTACK_MAX = 10_000_000;
const PAYSTACK_TRANSFER_MIN = 100;
// Guards the daily renewal run. The same secret the notify function's sweep
// uses: Supabase gives every function in a project the same secrets, so the
// database's one stored address works for both, with the function swapped.
const SWEEP_SECRET = Deno.env.get('NOTIFY_SWEEP_SECRET') ?? '';
// The site a finished checkout sends people back to. Set for the notify
// function already; secrets are shared across functions.
const SITE_URL = (Deno.env.get('SITE_URL') ?? '').replace(/\/+$/, '');
// How long a failed renewal keeps being retried, once a day, before it stops.
const RETRY_DAYS = 14;

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, stripe-signature, x-paystack-signature',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** Minor units: kobo, cents, pence. Both providers want integers. */
const minor = (amount: number) => Math.round(Number(amount) * 100);

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
const hmac = async (secret: string, message: string, hash: 'SHA-256' | 'SHA-512') => {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
};

// ── The vault for dealers' keys ──────────────────────────────────────────────
// A dealer's secret key can move their money, so it is never stored as typed:
// AES-GCM with a key only this function can derive, and read back only at the
// moment a payment needs it. The table it lives in has no policies at all.
//
// v2 is locked with PAYMENT_KEYS_SECRET alone, which nothing else uses, and
// nothing can be saved until it is set. v1 is what was saved before: locked
// with PAYMENT_KEYS_SECRET if it was set then, or else with the service-role
// key. Those still open, and become v2 the next time they are saved.
const vaultKeys = new Map<string, CryptoKey>();
async function vaultFor(secret: string) {
  if (!vaultKeys.has(secret)) {
    vaultKeys.set(secret, await crypto.subtle.importKey(
      'raw', await crypto.subtle.digest('SHA-256', enc.encode(`forecourt-payment-keys:${secret}`)),
      'AES-GCM', false, ['encrypt', 'decrypt'],
    ));
  }
  return vaultKeys.get(secret)!;
}
const b64 = (u8: Uint8Array) => btoa(String.fromCharCode(...u8));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function seal(plain: string) {
  if (!KEYS_SECRET) {
    throw new Error('PAYMENT_KEYS_SECRET is not set on the payments function, so a key cannot be stored safely. Set it in Supabase (Edge Functions, Secrets), then save again.');
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await vaultFor(KEYS_SECRET), enc.encode(plain)));
  return `v2:${b64(iv)}:${b64(sealed)}`;
}
async function unseal(stored: string) {
  const [version, iv, body] = stored.split(':');
  const tries = version === 'v2' ? [KEYS_SECRET] : [KEYS_SECRET, SERVICE_KEY];
  for (const secret of tries.filter(Boolean)) {
    try {
      return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await vaultFor(secret), unb64(body)));
    } catch { /* not this one */ }
  }
  throw new Error('A stored payment key could not be opened. PAYMENT_KEYS_SECRET may have changed since it was saved: save the key again.');
}

// ── Sandbox keys ─────────────────────────────────────────────────────────────
/** A sandbox key: its payments are pretend. */
const isTestKey = (provider: string, key: string) =>
  provider === 'flutterwave' ? /^FLWSECK_TEST/i.test(key) : /_test_/.test(key);

/** Refused while payments are live, unless this is a staging copy that allows them. */
function noTestKey(provider: string, key: string) {
  if (!ALLOW_TEST_KEYS && isTestKey(provider, key)) {
    throw new Error(`That ${PROVIDER_NAME[provider] ?? provider} key is a test key. Payments here are real, so it can't take or confirm one. Use the live key; for a staging copy, set PAYMENTS_TEST_KEYS=allow on the payments function.`);
  }
}

// ── Limits ───────────────────────────────────────────────────────────────────
/** The connection, hashed: counted per network, never stored as an IP. */
async function ipKey(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown';
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(`forecourt-ip:${ip}`))).slice(0, 32);
}

/**
 * Under the limit? A missing table (schema.sql not re-run) must not stop
 * payments, so that reads as yes, and says so in the logs.
 */
async function underLimit(key: string, seconds: number, limit: number) {
  const { data, error } = await db.rpc('rate_hit', { p_key: key, p_window_seconds: seconds, p_limit: limit });
  if (error) { console.error('payments: limits unavailable', error.message); return true; }
  return data !== false;
}

const SLOW_DOWN = (what: string) => json({ error: `Too many ${what} in a short time. Wait a little and try again.` }, 429);

// ── Signatures ───────────────────────────────────────────────────────────────
/**
 * Flutterwave sends a shared secret rather than a signature, so this is the
 * comparison. Length is not secret; the contents are, hence the fixed-time
 * loop instead of ===. An empty configured hash never matches, so a webhook
 * is ignored until someone has actually set one.
 */
function sameSecret(sent: string | null, expected: string) {
  if (!sent || !expected || sent.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < sent.length; i += 1) diff |= sent.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/**
 * Paystack signs the raw request body with the account's secret key
 * (HMAC-SHA512) and sends the result as x-paystack-signature. No separate
 * webhook secret exists for Paystack — the API key doubles as the signing key.
 */
async function verifyPaystackSignature(rawBody: string, signature: string | null, key: string) {
  if (!signature || !key) return false;
  return sameSecret(signature, await hmac(key, rawBody, 'SHA-512'));
}

/**
 * Stripe's header looks like `t=<unix seconds>,v1=<hex hmac>`. The signed
 * message is "<timestamp>.<raw body>", HMAC-SHA256'd with the webhook signing
 * secret — a different value from the API key. A stale timestamp is rejected
 * too, so a captured signature cannot be replayed indefinitely.
 */
async function verifyStripeSignature(rawBody: string, header: string | null, secret: string) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  const { t: timestamp, v1 } = parts;
  if (!timestamp || !v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false; // 5 minute tolerance
  return sameSecret(v1, await hmac(secret, `${timestamp}.${rawBody}`, 'SHA-256'));
}

/**
 * Where a finished checkout may send someone: back to this site, and nowhere
 * else. The address comes from the browser, so without this a checkout link
 * could be made that ends on any page at all once the card has gone through,
 * which is exactly where a fake "enter your card again" page would sit.
 * Subdomains of SITE_URL's own domain count as this site too, over https:
 * once storefronts live at <slug>.<domain>, a checkout started on one comes
 * back to it.
 */
//
// SITE_URL has to be set: without it the browser's own claim was trusted,
// and any https address passed. Checkout refuses to start until it is.
function safeReturn(raw: unknown, reference: string) {
  const fallback = `${SITE_URL}/pay/return?reference=${encodeURIComponent(reference)}`;
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    const u = new URL(raw);
    const site = new URL(SITE_URL);
    if (u.origin === site.origin) return u.toString();
    // forecourt.ng from https://www.forecourt.ng. A Vercel address is
    // shared with every other Vercel project, so its subdomains are not ours.
    const root = site.hostname.replace(/^www\./, '');
    const ours = u.protocol === 'https:' && !u.port && !u.username && !u.password
      && root.includes('.') && !/(^|\.)vercel\.app$/.test(root)
      && u.hostname.endsWith(`.${root}`);
    return ours ? u.toString() : fallback;
  } catch {
    return fallback;
  }
}

// ── Reading the platform and the dealer ─────────────────────────────────────
async function platformSettings() {
  const { data } = await db.from('platform_settings').select('payments_provider, commission_pct').eq('id', 1).maybeSingle();
  return { provider: data?.payments_provider ?? 'simulated', commission: Number(data?.commission_pct) || 0 };
}

async function loadPayment(reference: string) {
  const { data, error } = await db.from('payments').select('*').eq('reference', reference).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Unknown payment reference');
  return data;
}

/** Who is calling, from their own session token — not from anything the request body claims. */
async function callerOf(req: Request) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: member } = await db.from('memberships').select('role, dealership_id').eq('user_id', data.user.id).maybeSingle();
  return { userId: data.user.id, role: member?.role ?? null, dealershipId: member?.dealership_id ?? null };
}

/** A dealership's own staff, or platform staff — nobody else touches its payouts or refunds. */
async function mayManage(req: Request, dealershipId: string) {
  const caller = await callerOf(req);
  return Boolean(caller && (caller.role === 'platform' || (caller.role === 'dealer' && caller.dealershipId === dealershipId)));
}

/** Platform staff only. These keys collect for everyone, so a dealer is not enough. */
async function isStaff(req: Request) {
  const caller = await callerOf(req);
  return caller?.role === 'platform';
}

/** A dealer's own keys, unsealed — only ever at the moment a payment needs them. */
async function dealerKeys(dealershipId: string) {
  const { data } = await db.from('dealer_payment_secrets').select('secret_key, webhook_secret').eq('dealership_id', dealershipId).maybeSingle();
  if (!data?.secret_key) return null;
  return { secret: await unseal(data.secret_key), webhook: data.webhook_secret ? await unseal(data.webhook_secret) : '' };
}

// ── Where a payment goes ─────────────────────────────────────────────────────
type Provider = 'paystack' | 'stripe' | 'flutterwave';
type Route = {
  provider: Provider;
  key: string;
  collectedBy: 'platform' | 'dealer';
  subaccount?: string;
  publicKey?: string;   // Flutterwave's, for the card popup; public by design
};

const PROVIDER_NAME: Record<string, string> = { paystack: 'Paystack', stripe: 'Stripe', flutterwave: 'Flutterwave' };
const ENV_KEYS: Record<string, string> = { paystack: PAYSTACK_KEY, stripe: STRIPE_KEY, flutterwave: FLUTTERWAVE_KEY };
const ENV_HOOKS: Record<string, string> = { paystack: PAYSTACK_KEY, stripe: STRIPE_WEBHOOK_SECRET, flutterwave: FLUTTERWAVE_HASH };
const KEYED_PROVIDERS: Provider[] = ['paystack', 'stripe', 'flutterwave'];
// What the platform itself can bill through. Stripe is left to dealerships on
// their own keys: the platform's owner cannot open a Stripe account.
const PLATFORM_PROVIDERS: Provider[] = ['paystack', 'flutterwave'];

/**
 * The platform's own key for a provider: whatever staff saved in the console,
 * otherwise the environment variable. The console wins so a key can be
 * changed without a redeploy; the variable stays so nothing already deployed
 * stops working the moment this ships.
 */
async function platformKeys(provider: string) {
  const { data } = await db.from('platform_payment_secrets')
    .select('secret_key, webhook_secret').eq('provider', provider).maybeSingle();
  if (data?.secret_key) {
    return {
      secret: await unseal(data.secret_key),
      webhook: data.webhook_secret ? await unseal(data.webhook_secret) : '',
    };
  }
  return { secret: ENV_KEYS[provider] || '', webhook: ENV_HOOKS[provider] || '' };
}

async function platformRoute(provider: string): Promise<Route> {
  if (!PLATFORM_PROVIDERS.includes(provider as Provider)) {
    throw new Error(`${PROVIDER_NAME[provider] ?? provider} isn't one the platform bills through. Choose Paystack or Flutterwave in the console.`);
  }
  const { secret } = await platformKeys(provider);
  if (!secret) throw new Error(`The ${PROVIDER_NAME[provider] ?? provider} key isn't set up yet — add it in the platform console under Payments.`);
  noTestKey(provider, secret);
  return { provider: provider as Provider, key: secret, collectedBy: 'platform', publicKey: await platformPublicKey(provider) };
}

/** The platform's public key for a provider, if one was given: the console's, else the env variable. */
async function platformPublicKey(provider: string) {
  if (provider !== 'flutterwave') return '';
  const { data } = await db.from('platform_payment_keys').select('public_key').eq('provider', provider).maybeSingle();
  return String(data?.public_key || FLUTTERWAVE_PUBLIC_KEY || '');
}

/** Decided fresh for every checkout, from what the dealership has set up — never from the browser. */
async function routeFor(payment: Record<string, any>, platformProvider: string): Promise<Route> {
  if (payment.kind === 'plan' || !payment.dealership_id) return await platformRoute(platformProvider);
  const { data: payout } = await db.from('dealer_payouts').select('*').eq('dealership_id', payment.dealership_id).maybeSingle();
  if (KEYED_PROVIDERS.includes(payout?.method)) {
    const keys = await dealerKeys(payment.dealership_id);
    if (keys) {
      noTestKey(payout.method, keys.secret);
      return { provider: payout.method, key: keys.secret, collectedBy: 'dealer', publicKey: String(payout.public_key || '') };
    }
  }
  if (payout?.method === 'bank' && payout.subaccount_code) {
    const { secret } = await platformKeys('paystack');
    if (secret) {
      noTestKey('paystack', secret);
      return { provider: 'paystack', key: secret, collectedBy: 'platform', subaccount: payout.subaccount_code };
    }
  }
  return await platformRoute(platformProvider);
}

/** The account a payment was actually taken through — to check or refund it with the same one. */
async function routeOfPayment(payment: Record<string, any>): Promise<Route> {
  if (payment.collected_by === 'dealer') {
    const keys = await dealerKeys(payment.dealership_id);
    if (!keys) throw new Error("This dealership's own payment keys have been removed, so this payment can't be checked here.");
    noTestKey(payment.provider, keys.secret);
    return { provider: payment.provider, key: keys.secret, collectedBy: 'dealer' };
  }
  return await platformRoute(payment.provider);
}

/**
 * The receipt, from the server, so it goes whether or not the customer ever
 * comes back to the page they paid from. A bank transfer can confirm minutes
 * after they have closed it. Sent once per payment however often it is asked.
 */
async function sendReceipt(reference: string) {
  await fetch(`${SUPABASE_URL}/functions/v1/notify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'receipt', reference }),
  }).catch(() => {});
}

/**
 * The one write that matters, and it is one: settle_verified marks the
 * payment paid and moves its order, hire or plan along in the same
 * transaction. A replayed webhook changes nothing; a payment an earlier
 * failure left paid but unapplied is applied now.
 */
async function settle(reference: string, providerRef: string | null, card: SavedCard | null = null) {
  const payment = await loadPayment(reference);
  if (payment.status === 'paid' && payment.applied_at) return payment;

  const { data: newly, error } = await db.rpc('settle_verified', { p_reference: reference, p_provider_ref: providerRef });
  if (error) throw new Error(error.message);
  if (!newly) return payment;

  // A plan paid by card, where the dealer asked for it to renew itself:
  // keep what the provider handed back. Only the last four and the expiry
  // are readable; the token is sealed.
  if (payment.kind === 'plan' && payment.detail?.save_card === true && card) {
    await keepCard(payment.dealership_id, card).catch((e) => console.error('payments: card not kept', e.message));
  }
  await sendReceipt(reference);

  return { ...payment, status: 'paid' };
}

/** What the provider says was paid — settled only when it is exactly what was owed. */
type Confirmed = { id: string; amount: number; currency: string; card?: SavedCard | null } | null;

/** A card the provider says can be charged again, and what may be shown of it. */
type SavedCard = {
  provider: Provider;
  token: string;          // Paystack authorization_code, Flutterwave card token
  email: string;          // Paystack will only charge the email the card was first used with
  brand: string;
  last4: string;
  expMonth: number | null;
  expYear: number | null;
};
const matches = (payment: Record<string, any>, c: Confirmed) =>
  Boolean(c && c.amount === minor(payment.amount) && c.currency.toUpperCase() === String(payment.currency).toUpperCase());

const VERIFY: Record<Provider, (payment: Record<string, any>, key: string) => Promise<Confirmed>> = {
  paystack: (p, key) => paystackVerify(p.reference, key),
  stripe: stripeVerify,
  flutterwave: (p, key) => flutterwaveVerify(p, key),
};

async function confirm(payment: Record<string, any>, route: Route) {
  noTestKey(route.provider, route.key);
  const c = await VERIFY[route.provider](payment, route.key);
  if (c && !matches(payment, c)) {
    console.error('payments: amount or currency did not match — not settled', { reference: payment.reference, confirmed: c });
    return null;
  }
  return c;
}

/** What each provider says when asked to refund something already refunded. */
const ALREADY_REFUNDED = /already (been )?(fully )?(refunded|reversed)|fully reversed|has been reversed|charge_already_refunded|refund already/i;

/**
 * A refund, in three steps that can each be retried. First the payment is
 * claimed (paid → refunding), so a second click finds it taken and stops.
 * Then the provider is asked; one that says it already did it counts as
 * done, which is what makes a retry after a timeout safe. Last,
 * finish_refund marks it refunded and takes it off the order in one
 * transaction. If the provider refuses, the payment goes back to paid.
 */
async function refund(payment: Record<string, any>, route: Route) {
  if (payment.status === 'paid') {
    const { data: claimed, error } = await db.from('payments')
      .update({ status: 'refunding' }).eq('id', payment.id).eq('status', 'paid').select('id');
    if (error) throw new Error(error.message);
    if (!claimed?.length) throw new Error('This payment is already being refunded.');
  }

  try {
    if (route.provider === 'paystack') await paystackRefund(payment.reference, route.key);
    else if (route.provider === 'flutterwave') await flutterwaveRefund(payment, route.key);
    else await stripeRefund(payment, route.key);
  } catch (err) {
    const message = (err as Error).message;
    if (!ALREADY_REFUNDED.test(message)) {
      await db.from('payments').update({
        status: 'paid',
        detail: { ...(payment.detail ?? {}), refund_error: message.slice(0, 300), refund_failed_at: new Date().toISOString() },
      }).eq('id', payment.id).eq('status', 'refunding');
      throw err;
    }
  }

  const { error } = await db.rpc('finish_refund', { p_payment: payment.id });
  if (error) {
    throw new Error(`${PROVIDER_NAME[route.provider]} has given the money back, but recording it failed (${error.message}). Press refund again to finish.`);
  }
}

// ── Paystack ───────────────────────────────────────────────────────────────
async function paystack(key: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`https://api.paystack.co${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!body.status) throw new Error(body.message || `Paystack refused (${res.status})`);
  return body.data;
}

async function paystackCheckout(payment: Record<string, any>, returnUrl: string, route: Route, commission: number, method: Method) {
  const data = await paystack(route.key, '/transaction/initialize', {
    method: 'POST',
    body: JSON.stringify({
      email: payment.email || 'customer@forecourt.app',
      amount: minor(payment.amount),
      currency: payment.currency,
      reference: payment.reference,
      callback_url: returnUrl,
      // One way at a time, so a card the dealer asked to keep is really a
      // card, and a transfer is really a transfer.
      channels: method === 'transfer' ? ['bank_transfer'] : ['card'],
      metadata: { kind: payment.kind, dealership_id: payment.dealership_id, ...payment.detail },
      // Paid into the dealer's bank: Paystack settles to their subaccount, the
      // dealer bears Paystack's fee on their own money, and Forecourt keeps
      // its commission — nothing, unless one has been set.
      ...(route.subaccount ? {
        subaccount: route.subaccount,
        bearer: 'subaccount',
        ...(commission > 0 ? { transaction_charge: Math.round(minor(payment.amount) * commission / 100) } : {}),
      } : {}),
    }),
  });
  return data.authorization_url as string;
}

async function paystackVerify(reference: string, key: string): Promise<Confirmed> {
  const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  const body = await res.json();
  const d = body?.data;
  if (d?.status !== 'success') return null;
  const a = d.authorization;
  const card: SavedCard | null = a?.reusable === true && a?.channel === 'card' && a?.authorization_code
    ? {
      provider: 'paystack', token: String(a.authorization_code), email: String(d.customer?.email || ''),
      brand: String(a.brand || a.card_type || 'Card').trim(), last4: String(a.last4 || ''),
      expMonth: Number(a.exp_month) || null, expYear: Number(a.exp_year) || null,
    }
    : null;
  return { id: String(d.id ?? reference), amount: Number(d.amount), currency: String(d.currency), card };
}

/** Paystack refunds by transaction reference directly — no lookup needed. */
async function paystackRefund(transactionReference: string, key: string) {
  await paystack(key, '/refund', { method: 'POST', body: JSON.stringify({ transaction: transactionReference }) });
}

// ── Stripe ─────────────────────────────────────────────────────────────────
async function stripeApi(key: string, path: string, form?: URLSearchParams, idempotency?: string) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method: form ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${key}`,
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(idempotency ? { 'Idempotency-Key': idempotency } : {}),
    },
    body: form,
  });
  return await res.json().catch(() => ({}));
}

/** The Checkout Sessions opened for this payment, newest last. */
const stripeSessionsOf = (payment: Record<string, any>): string[] =>
  (Array.isArray(payment.detail?.stripe_sessions) ? payment.detail.stripe_sessions : []).filter((s: unknown) => typeof s === 'string');

/** Raised when an earlier session for this payment turns out to be paid. */
class AlreadyPaid extends Error {}

/**
 * Opening a new session closes the payment's earlier ones first, so at most
 * one can ever be paid: each checkout click used to open another, all with
 * the same reference, and a buyer could pay two of them.
 */
async function stripeCheckout(payment: Record<string, any>, returnUrl: string, key: string) {
  for (const id of stripeSessionsOf(payment)) {
    const s = await stripeApi(key, `/checkout/sessions/${encodeURIComponent(id)}`);
    if (s?.payment_status === 'paid') throw new AlreadyPaid('That payment has already gone through.');
    if (s?.status === 'open') await stripeApi(key, `/checkout/sessions/${encodeURIComponent(id)}/expire`, new URLSearchParams());
  }
  const form = new URLSearchParams({
    mode: 'payment',
    success_url: returnUrl,
    cancel_url: returnUrl,
    client_reference_id: payment.reference,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': String(payment.currency).toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(minor(payment.amount)),
    'line_items[0][price_data][product_data][name]':
      payment.kind === 'plan' ? 'Forecourt subscription' : (payment.detail?.vehicle ?? 'Forecourt payment'),
    'metadata[reference]': payment.reference,
  });
  if (payment.email) form.set('customer_email', payment.email);

  const body = await stripeApi(key, '/checkout/sessions', form);
  if (body.error) throw new Error(body.error.message);
  return { url: body.url as string, id: String(body.id) };
}

/** The one session among this payment's that was paid, checked by its own id. */
async function paidStripeSession(payment: Record<string, any>, key: string) {
  const ids = stripeSessionsOf(payment);
  // Paid before sessions were kept: the old lookup by reference, as it was.
  if (!ids.length) {
    const list = await stripeApi(key, `/checkout/sessions?limit=10&client_reference_id=${encodeURIComponent(payment.reference)}`);
    return (list?.data || []).find((s: Record<string, any>) => s.payment_status === 'paid') ?? null;
  }
  for (const id of [...ids].reverse()) {
    const s = await stripeApi(key, `/checkout/sessions/${encodeURIComponent(id)}`);
    if (s?.client_reference_id === payment.reference && s?.payment_status === 'paid') return s;
  }
  // Two checkouts opened in the same moment can leave one unrecorded; it is
  // still this payment's if it carries this payment's reference.
  const list = await stripeApi(key, `/checkout/sessions?limit=10&client_reference_id=${encodeURIComponent(payment.reference)}`);
  return (list?.data || []).find((s: Record<string, any>) => s.client_reference_id === payment.reference && s.payment_status === 'paid') ?? null;
}

async function stripeVerify(payment: Record<string, any>, key: string): Promise<Confirmed> {
  const s = await paidStripeSession(payment, key);
  return s ? { id: s.id, amount: Number(s.amount_total), currency: String(s.currency) } : null;
}

/**
 * A Checkout Session cannot be refunded directly — its payment_intent can.
 * Keyed for Stripe's idempotency, so a retry is the same refund, not another.
 */
async function stripeRefund(payment: Record<string, any>, key: string) {
  const session = await paidStripeSession(payment, key);
  if (!session?.payment_intent) throw new Error('Could not find the original Stripe payment to refund');
  const body = await stripeApi(key, '/refunds', new URLSearchParams({ payment_intent: String(session.payment_intent) }), `refund-${payment.reference}`);
  if (body.error) throw new Error(body.error.code === 'charge_already_refunded' ? 'charge_already_refunded' : body.error.message);
}

// ── Flutterwave ────────────────────────────────────────────────────────────
// Unlike the other two, Flutterwave talks in whole currency units — naira,
// not kobo. Everything here converts at the boundary so the rest of the file
// keeps working in minor units and `matches` stays one comparison.
async function flutterwave(key: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`https://api.flutterwave.com/v3${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (body.status !== 'success') throw new Error(body.message || `Flutterwave refused (${res.status})`);
  return body.data;
}

async function flutterwaveCheckout(payment: Record<string, any>, returnUrl: string, key: string, method: Method) {
  const data = await flutterwave(key, '/payments', {
    method: 'POST',
    body: JSON.stringify({
      tx_ref: payment.reference,
      payment_options: method === 'transfer' ? 'banktransfer' : 'card',
      amount: Number(payment.amount),
      currency: String(payment.currency).toUpperCase(),
      redirect_url: returnUrl,
      customer: { email: payment.email || 'customer@forecourt.app' },
      meta: { kind: payment.kind, dealership_id: payment.dealership_id },
      customizations: {
        title: payment.kind === 'plan' ? 'Forecourt subscription' : (payment.detail?.vehicle ?? 'Forecourt payment'),
      },
    }),
  });
  return String(data.link);
}

/** By our own reference, so a replayed or guessed transaction id proves nothing. */
async function flutterwaveTransaction(reference: string, key: string) {
  const res = await fetch(
    `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`,
    { headers: { Authorization: `Bearer ${key}` } },
  );
  const body = await res.json().catch(() => ({}));
  return body?.status === 'success' ? body.data : null;
}

/**
 * Every reference a payment may have been made under at Flutterwave: its own
 * (card, hosted page) and one per one-time transfer account, since each new
 * account needs a reference Flutterwave hasn't seen before.
 */
const flutterwaveRefsOf = (payment: Record<string, any>): string[] =>
  [payment.reference, ...((payment.detail?.transfer_refs as string[] | undefined) ?? [])];

/** A transfer account's reference back to its payment's: FC-…-BT2 → FC-…. */
const baseReference = (ref: string) => String(ref).replace(/-BT\d{1,2}$/, '');

/** The successful Flutterwave transaction behind a payment, under any of its references. */
async function flutterwavePaid(payment: Record<string, any>, key: string) {
  for (const ref of flutterwaveRefsOf(payment)) {
    const d = await flutterwaveTransaction(ref, key);
    if (d?.status === 'successful') return d;
  }
  return null;
}

async function flutterwaveVerify(payment: Record<string, any>, key: string): Promise<Confirmed> {
  const d = await flutterwavePaid(payment, key);
  if (!d) return null;
  const c = d.card;
  const [mm, yy] = String(c?.expiry || '').split('/');
  const card: SavedCard | null = d.payment_type === 'card' && c?.token
    ? {
      provider: 'flutterwave', token: String(c.token), email: String(d.customer?.email || ''),
      brand: String(c.type || 'Card'), last4: String(c.last_4digits || ''),
      expMonth: Number(mm) || null, expYear: yy ? 2000 + (Number(yy) % 100) : null,
    }
    : null;
  return { id: String(d.id ?? payment.reference), amount: minor(Number(d.amount)), currency: String(d.currency), card };
}

async function flutterwaveRefund(payment: Record<string, any>, key: string) {
  const d = await flutterwavePaid(payment, key);
  if (!d?.id) throw new Error('Could not find the original Flutterwave payment to refund');
  await flutterwave(key, `/transactions/${d.id}/refund`, { method: 'POST', body: JSON.stringify({ amount: Number(d.amount) }) });
}

// ── Flutterwave: everything on Forecourt's own page ─────────────────────────
/** How long a one-time transfer account stays open. */
const TRANSFER_SECONDS = 3600;
/** New accounts for one payment, after earlier ones ran out. */
const MAX_TRANSFER_ACCOUNTS = 5;

/**
 * When the account stops taking money, as an ISO time, or null when Flutterwave
 * didn't say. Its `account_expiration` has come back as a timestamp, a date
 * string and "N/A", so anything that isn't a sensible time in the next two days
 * is treated as unknown. Unknown means no countdown is shown: guessing one
 * could tell someone an open account was closed, or a closed one was open.
 */
function expiryOf(raw: unknown): string | null {
  const now = Date.now();
  let t = NaN;
  if (typeof raw === 'number' || (typeof raw === 'string' && /^\d+$/.test(raw))) {
    const n = Number(raw);
    t = n < 1e12 ? n * 1000 : n;
  } else if (typeof raw === 'string') {
    t = Date.parse(raw);
  }
  const ok = Number.isFinite(t) && t > now + 60_000 && t < now + 48 * 3600_000;
  return ok ? new Date(t).toISOString() : null;
}

/**
 * A one-time account for this payment, from Flutterwave's bank-transfer
 * charge. The buyer sees it on Forecourt's own sheet and sends from their
 * banking app; Flutterwave's webhook (or the sheet asking) confirms it. The
 * reply has carried the account under `meta.authorization`, at the top level
 * or under `data`, so both are read.
 */
async function flutterwaveTransferAccount(payment: Record<string, any>, key: string, txRef: string) {
  const res = await fetch('https://api.flutterwave.com/v3/charges?type=bank_transfer', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tx_ref: txRef,
      amount: Number(payment.amount),
      currency: 'NGN',
      email: payment.email || 'customer@forecourt.app',
      is_permanent: false,
      bank_transfer_options: { expires: TRANSFER_SECONDS },
      meta: { kind: payment.kind, dealership_id: payment.dealership_id, reference: payment.reference },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (body.status !== 'success') throw new Error(body.message || `Flutterwave refused (${res.status})`);
  const a = body.meta?.authorization ?? body.data?.meta?.authorization ?? {};
  if (!a.transfer_account) throw new Error("Flutterwave didn't send an account number. Try again in a moment, or pay by card.");
  return {
    txRef,
    bank: String(a.transfer_bank || ''),
    accountNumber: String(a.transfer_account),
    amount: Number(a.transfer_amount ?? payment.amount),
    note: String(a.transfer_note || '').slice(0, 300),
    expiresAt: expiryOf(a.account_expiration),
    createdAt: new Date().toISOString(),
  };
}

/** What the card popup needs. Nothing here is secret: the public key is made to be in a browser. */
function flutterwaveInline(payment: Record<string, any>, route: Route) {
  return {
    public_key: route.publicKey,
    tx_ref: payment.reference,
    amount: Number(payment.amount),
    currency: String(payment.currency).toUpperCase(),
    payment_options: 'card',
    customer: { email: payment.email || 'customer@forecourt.app' },
    meta: { kind: payment.kind, dealership_id: payment.dealership_id },
    customizations: {
      title: payment.kind === 'plan' ? 'Forecourt subscription' : (payment.detail?.vehicle ?? 'Forecourt payment'),
      description: `Reference ${payment.reference}`,
    },
  };
}

// ── Setting up how a dealer is paid ─────────────────────────────────────────
/** The platform's Paystack, whichever way it was set. Paying into a bank needs it. */
async function needPlatformPaystack() {
  const { secret } = await platformKeys('paystack');
  if (!secret) {
    throw new Error("The platform's Paystack isn't connected yet, so paying into a bank account isn't available. A dealership's own keys still work.");
  }
  return secret;
}

// The list changes rarely; asked once an hour per running copy, not per click.
let bankCache: { at: number; banks: { code: string; name: string }[] } | null = null;

async function payoutBanks() {
  if (bankCache && Date.now() - bankCache.at < 3_600_000) return bankCache.banks;
  const key = await needPlatformPaystack();
  const country = PAYSTACK_COUNTRY[PAYOUT_CURRENCY] || 'nigeria';
  const rows = await paystack(key, `/bank?country=${encodeURIComponent(country)}&currency=${PAYOUT_CURRENCY}&perPage=200`);
  const banks = (rows || [])
    .filter((b: Record<string, unknown>) => b.active !== false && !b.is_deleted)
    .map((b: Record<string, unknown>) => ({ code: String(b.code), name: String(b.name) }));
  bankCache = { at: Date.now(), banks };
  return banks;
}

async function resolveAccount(bankCode: string, accountNumber: string) {
  const key = await needPlatformPaystack();
  if (!/^\d{6,20}$/.test(accountNumber)) throw new Error('That account number looks wrong — digits only.');
  if (!(await payoutBanks()).some((b) => b.code === bankCode)) throw new Error('Choose the bank from the list.');
  const d = await paystack(key,
    `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`)
    .catch(() => { throw new Error("Paystack couldn't find that account at that bank — check the number and the bank."); });
  return String(d.account_name || '');
}

async function payIntoBank(dealershipId: string, bankCode: string, accountNumber: string) {
  const key = await needPlatformPaystack();
  const { data: d } = await db.from('dealerships').select('name, email, currency').eq('id', dealershipId).single();
  if (!d) throw new Error('That dealership no longer exists.');
  if (String(d.currency || '').toUpperCase() !== PAYOUT_CURRENCY) {
    throw new Error(`Paying into a bank works for ${PAYOUT_CURRENCY} storefronts — use your own Paystack or Stripe keys instead.`);
  }
  const accountName = await resolveAccount(bankCode, accountNumber);
  const { data: existing } = await db.from('dealer_payouts').select('subaccount_code').eq('dealership_id', dealershipId).maybeSingle();
  // percentage_charge 0: the whole payment is the dealer's. Any commission is
  // taken per payment instead (transaction_charge), so changing it never
  // means touching every dealer's subaccount.
  const fields = {
    business_name: d.name, settlement_bank: bankCode, account_number: accountNumber,
    percentage_charge: 0, primary_contact_email: d.email || undefined,
  };
  const sub = existing?.subaccount_code
    ? await paystack(key, `/subaccount/${existing.subaccount_code}`, { method: 'PUT', body: JSON.stringify(fields) })
    : await paystack(key, '/subaccount', { method: 'POST', body: JSON.stringify(fields) });
  const banks = await payoutBanks().catch(() => []);
  const row = {
    dealership_id: dealershipId, method: 'bank',
    subaccount_code: sub.subaccount_code || existing?.subaccount_code,
    bank_code: bankCode, bank_name: banks.find((b: { code: string }) => b.code === bankCode)?.name || sub.settlement_bank || '',
    account_last4: accountNumber.slice(-4), account_name: accountName || sub.account_name || '',
    key_hint: null, live: !key.startsWith('sk_test_'), updated_at: new Date().toISOString(),
  };
  const { error } = await db.from('dealer_payouts').upsert(row);
  if (error) throw new Error(error.message);
  await db.from('dealer_payment_secrets').delete().eq('dealership_id', dealershipId);
  return row;
}

/**
 * Everything that can be known about a key without spending it: that it is
 * the right shape for its provider, that it is a secret and not a public key,
 * and that the provider itself accepts it. Shared, so a key the platform
 * pastes is held to exactly the standard a dealership's is.
 */
async function checkKeys(provider: string, secretKey: string, webhookSecret: string, publicKey = '') {
  const key = String(secretKey || '').trim();
  const whsec = String(webhookSecret || '').trim();
  const pub = String(publicKey || '').trim();
  // Flutterwave's public key is optional: with it, cards are taken in a popup
  // over Forecourt; without it, on Flutterwave's own page. It must be the
  // same mode as the secret key, or the popup would charge a different account.
  if (pub) {
    if (provider !== 'flutterwave') throw new Error('Only Flutterwave uses a public key here.');
    if (!/^FLWPUBK(_TEST)?-[A-Za-z0-9-]+$/i.test(pub)) throw new Error("That doesn't look like a Flutterwave public key — it starts with FLWPUBK-.");
    if (/^FLWPUBK_TEST/i.test(pub) !== /^FLWSECK_TEST/i.test(key)) {
      throw new Error('The public key and the secret key must both be live, or both be test keys.');
    }
  }
  if (!KEYED_PROVIDERS.includes(provider as Provider)) throw new Error('Choose Paystack, Stripe or Flutterwave.');
  if (/^pk_/.test(key)) throw new Error("That's your public key — paste the secret key, the one starting sk_.");
  if (/^FLWPUBK/i.test(key)) throw new Error("That's your public key — paste the secret key, the one starting FLWSECK.");

  if (provider === 'flutterwave') {
    if (!/^FLWSECK(_TEST)?-[A-Za-z0-9-]+$/i.test(key)) {
      throw new Error("That doesn't look like a Flutterwave secret key — it starts with FLWSECK-.");
    }
    if (!whsec) {
      throw new Error('Flutterwave also needs the secret hash you set in its dashboard — it is how we know a payment really went through.');
    }
  } else {
    if (!/^(sk|rk)_(live|test)_[A-Za-z0-9]+$/.test(key)) throw new Error("That doesn't look like a secret key — it starts with sk_live_ or sk_test_.");
    if (provider === 'stripe' && !/^whsec_[A-Za-z0-9]+$/.test(whsec)) {
      throw new Error("Stripe also needs the webhook signing secret (it starts with whsec_) — it's how we know a payment really went through.");
    }
  }

  // One harmless read with the key proves it's real and live for this provider.
  let refusal = '';
  const ok = provider === 'paystack'
    ? await fetch('https://api.paystack.co/balance', { headers: { Authorization: `Bearer ${key}` } }).then((r) => r.json()).then((b) => Boolean(b?.status)).catch(() => false)
    : provider === 'flutterwave'
      // The list of banks: every account can read it, and only a real key
      // gets it. (It used to ask for the account's subaccounts, and an
      // account with none is answered "Subaccounts not found", an error.)
      ? await fetch('https://api.flutterwave.com/v3/banks/NG', { headers: { Authorization: `Bearer ${key}` } }).then((r) => r.json())
        .then((b) => {
          if (b?.status === 'success') return true;
          // The key got in; there was just nothing to list.
          if (/not found/i.test(String(b?.message || ''))) return true;
          // Flutterwave says why: a wrong key, an IP whitelist, live mode not
          // yet approved. Its own words beat a guess.
          refusal = typeof b?.message === 'string' ? b.message.slice(0, 160) : '';
          return false;
        }).catch(() => false)
      : await fetch('https://api.stripe.com/v1/balance', { headers: { Authorization: `Bearer ${key}` } }).then((r) => r.ok).catch(() => false);
  if (!ok) {
    throw new Error(`${PROVIDER_NAME[provider]} didn't accept that key${refusal ? ` (it said: "${refusal}")` : ''}. Copy it again from your dashboard.`);
  }
  noTestKey(provider, key);

  return {
    key,
    whsec,
    pub,
    hint: key.slice(-4),
    live: provider === 'flutterwave' ? !/^FLWSECK_TEST/i.test(key) : key.includes('_live_'),
  };
}

/**
 * The platform's own key for a provider. Same checks, same vault, same
 * promise that it is never readable again — the only difference is that this
 * one collects for the platform rather than for one dealership.
 */
async function savePlatformKeys(provider: string, secretKey: string, webhookSecret: string, publicKey = '') {
  const { key, whsec, pub, hint, live } = await checkKeys(provider, secretKey, webhookSecret, publicKey);

  const { error: secretErr } = await db.from('platform_payment_secrets').upsert({
    provider, secret_key: await seal(key), webhook_secret: whsec ? await seal(whsec) : null,
    updated_at: new Date().toISOString(),
  });
  if (secretErr) throw new Error(secretErr.message);

  const row = { provider, key_hint: hint, live, has_webhook: Boolean(whsec), public_key: pub || null, updated_at: new Date().toISOString() };
  const { error } = await db.from('platform_payment_keys').upsert(row);
  if (error) throw new Error(error.message);
  return row;
}

async function clearPlatformKeys(provider: string) {
  if (!KEYED_PROVIDERS.includes(provider as Provider)) throw new Error('Unknown provider');
  await db.from('platform_payment_secrets').delete().eq('provider', provider);
  await db.from('platform_payment_keys').delete().eq('provider', provider);
}

/**
 * What is set up, for the console to show. Never a key — only its last four,
 * and where it came from, so staff can see that a variable set at deploy time
 * is doing the work even though the console box looks empty.
 */
async function platformKeyStatus() {
  const { data } = await db.from('platform_payment_keys').select('*');
  const saved = new Map((data || []).map((r) => [r.provider, r]));
  return PLATFORM_PROVIDERS.map((provider) => {
    const row = saved.get(provider);
    if (row) {
      return {
        provider, source: 'console', hint: row.key_hint, live: row.live, hasWebhook: row.has_webhook,
        hasPublicKey: Boolean(row.public_key || (provider === 'flutterwave' && FLUTTERWAVE_PUBLIC_KEY)), updatedAt: row.updated_at,
      };
    }
    const envKey = ENV_KEYS[provider];
    if (envKey) {
      return {
        provider, source: 'env', hint: envKey.slice(-4),
        live: provider === 'flutterwave' ? !/^FLWSECK_TEST/i.test(envKey) : envKey.includes('_live_'),
        hasWebhook: Boolean(ENV_HOOKS[provider]),
        hasPublicKey: provider === 'flutterwave' && Boolean(FLUTTERWAVE_PUBLIC_KEY), updatedAt: null,
      };
    }
    return { provider, source: null, hint: null, live: null, hasWebhook: false, hasPublicKey: false, updatedAt: null };
  });
}

/** A dealer's own keys — checked with the provider before anything is kept, then sealed. */
async function useOwnKeys(dealershipId: string, provider: string, secretKey: string, webhookSecret: string, publicKey = '') {
  const { key, whsec, pub, hint, live } = await checkKeys(provider, secretKey, webhookSecret, publicKey);

  const { error: secretErr } = await db.from('dealer_payment_secrets').upsert({
    dealership_id: dealershipId, secret_key: await seal(key), webhook_secret: whsec ? await seal(whsec) : null,
    updated_at: new Date().toISOString(),
  });
  if (secretErr) throw new Error(secretErr.message);
  const row = {
    dealership_id: dealershipId, method: provider, subaccount_code: null, bank_code: null, bank_name: null,
    account_last4: null, account_name: null, key_hint: hint, live, public_key: pub || null,
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from('dealer_payouts').upsert(row);
  if (error) throw new Error(error.message);
  return row;
}

async function clearPayout(dealershipId: string) {
  await db.from('dealer_payment_secrets').delete().eq('dealership_id', dealershipId);
  await db.from('dealer_payouts').delete().eq('dealership_id', dealershipId);
}

/**
 * What is still owed on a payment's order or hire, read fresh: another
 * checkout may have paid it since this one was opened. Null for a plan.
 */
async function stillOwing(payment: Record<string, any>) {
  if (payment.kind === 'order') {
    const { data: o } = await db.from('orders').select('amount, amount_paid, status').eq('id', payment.subject_id).maybeSingle();
    if (!o || ['cancelled', 'refunded'].includes(o.status)) return 0;
    return Number(o.amount) - Number(o.amount_paid || 0);
  }
  if (payment.kind === 'booking') {
    const { data: b } = await db.from('bookings').select('total, deposit_due, amount_paid, status').eq('id', payment.subject_id).maybeSingle();
    if (!b || ['cancelled', 'refunded'].includes(b.status)) return 0;
    return Number(b.total) + Number(b.deposit_due || 0) - Number(b.amount_paid || 0);
  }
  return null;
}

/**
 * Account-name lookups spend the platform's Paystack key: ten an hour and
 * forty a day for one person, thirty an hour from one connection.
 */
async function lookupsAllowed(userId: string, req: Request) {
  const ip = await ipKey(req);
  return await underLimit(`resolve:u:${userId}:h`, 3600, 10)
    && await underLimit(`resolve:u:${userId}:d`, 86400, 40)
    && await underLimit(`resolve:ip:${ip}`, 3600, 30);
}

// ── Ways to pay ─────────────────────────────────────────────────────────────
type Method = 'card' | 'transfer';

/**
 * Which ways this payment can go through the account it would be taken by.
 * Pay with Transfer is Paystack's and Flutterwave's, in naira (and cedis for
 * Paystack), and Paystack's has the same 10,000,000 ceiling a card does.
 */
function methodsFor(route: Route, payment: Record<string, any>) {
  const amount = Number(payment.amount);
  const currency = String(payment.currency).toUpperCase();
  const card = route.provider !== 'paystack' || amount <= PAYSTACK_MAX;
  const transfer = route.provider === 'paystack'
    ? ['NGN', 'GHS'].includes(currency) && amount >= PAYSTACK_TRANSFER_MIN && amount <= PAYSTACK_MAX
    : route.provider === 'flutterwave' ? currency === 'NGN' : false;
  return {
    card, transfer, provider: route.provider, max: route.provider === 'paystack' ? PAYSTACK_MAX : null,
    // What can happen on Forecourt's own page, with no redirect: a Flutterwave
    // transfer always, a Flutterwave card when there is a public key for its popup.
    inline: {
      transfer: transfer && route.provider === 'flutterwave',
      card: card && route.provider === 'flutterwave' && Boolean(route.publicKey),
    },
  };
}

// ── Cards kept for renewing ─────────────────────────────────────────────────
async function keepCard(dealershipId: string, card: SavedCard) {
  const { error: secretErr } = await db.from('plan_card_secrets').upsert({
    dealership_id: dealershipId,
    secret: await seal(JSON.stringify({ provider: card.provider, token: card.token, email: card.email })),
    updated_at: new Date().toISOString(),
  });
  if (secretErr) throw new Error(secretErr.message);
  const { error } = await db.from('plan_cards').upsert({
    dealership_id: dealershipId, provider: card.provider, brand: card.brand, last4: card.last4,
    exp_month: card.expMonth, exp_year: card.expYear, saved_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

/** The card behind a renewal, unsealed only at the moment it is charged. */
async function cardFor(dealershipId: string) {
  const { data } = await db.from('plan_card_secrets').select('secret').eq('dealership_id', dealershipId).maybeSingle();
  if (!data?.secret) return null;
  if (data.secret.startsWith('sim:')) return { provider: 'simulated', token: '', email: '', last4: data.secret.slice(4) };
  return JSON.parse(await unseal(data.secret)) as { provider: Provider; token: string; email: string; last4?: string };
}

type Charged = { outcome: 'paid' | 'declined' | 'needs_you' | 'pending' | 'error'; message: string; card?: string };

/** Paystack: charge the authorization it gave us, for the payment row's own reference. */
async function paystackCharge(key: string, token: string, email: string, payment: Record<string, any>): Promise<Charged> {
  const res = await fetch('https://api.paystack.co/transaction/charge_authorization', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      authorization_code: token, email, amount: minor(payment.amount), currency: payment.currency,
      reference: payment.reference, metadata: { kind: 'plan', auto: true, dealership_id: payment.dealership_id },
    }),
  });
  const body = await res.json().catch(() => ({}));
  const d = body?.data;
  if (!body?.status) return { outcome: 'declined', message: String(body?.message || `Paystack refused (${res.status})`) };
  if (d?.status === 'success') return { outcome: 'paid', message: '' };
  // The bank wants the cardholder to approve it themselves. Not a decline,
  // but nothing a job running at 7am can do: the dealer pays by hand.
  if (d?.paused || d?.status === 'send_otp' || d?.status === 'open_url') {
    return { outcome: 'needs_you', message: 'Your bank wants you to approve this payment yourself.' };
  }
  if (d?.status === 'pending' || d?.status === 'ongoing') return { outcome: 'pending', message: 'Still processing at the bank.' };
  return { outcome: 'declined', message: String(d?.gateway_response || d?.message || 'Declined by the bank') };
}

/** Flutterwave: a tokenized charge, then verified by our reference like any other. */
async function flutterwaveCharge(key: string, token: string, email: string, payment: Record<string, any>): Promise<Charged> {
  const res = await fetch('https://api.flutterwave.com/v3/tokenized-charges', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token, email, amount: Number(payment.amount), currency: String(payment.currency).toUpperCase(),
      country: String(payment.currency).toUpperCase() === 'NGN' ? 'NG' : undefined,
      tx_ref: payment.reference, narration: 'Plan renewal',
    }),
  });
  const body = await res.json().catch(() => ({}));
  const d = body?.data;
  // Flutterwave may hand back a fresh token after a charge; keep using the
  // newest one it gave.
  const fresh = d?.card?.token && d.card.token !== token ? String(d.card.token) : undefined;
  if (body?.status !== 'success') return { outcome: 'declined', message: String(body?.message || `Flutterwave refused (${res.status})`) };
  if (d?.status === 'successful') return { outcome: 'paid', message: '', card: fresh };
  if (d?.status === 'pending') return { outcome: 'pending', message: 'Still processing at the bank.', card: fresh };
  return { outcome: 'declined', message: String(d?.processor_response || 'Declined by the bank'), card: fresh };
}

/**
 * One try at renewing one dealership. A payment row of its own, like any
 * other plan payment, so start_payment prices it and apply_payment moves the
 * date; charged with the kept card; settled only once the provider confirms
 * the amount; and written down either way, which is what spaces the retries
 * a day apart and tells the emails what happened.
 */
async function renewOne(row: Record<string, any>, platformProvider: string) {
  const record = async (outcome: string, message: string, payment: Record<string, any> | null) => {
    await db.from('plan_renewals').insert({
      dealership_id: row.dealership_id, period_ends: row.period_ends, outcome, message: message.slice(0, 300),
      reference: payment?.reference ?? null, amount: row.amount, currency: row.currency,
    });
    if (payment && outcome !== 'paid' && outcome !== 'pending') {
      await db.from('payments').update({ status: 'failed' }).eq('id', payment.id).eq('status', 'pending');
    }
    return outcome;
  };

  const card = await cardFor(row.dealership_id).catch(() => null);
  if (!card) return record('error', 'No card to charge', null);

  const { data: opened, error } = await db.rpc('start_payment', {
    p_kind: 'plan', p_dealership: row.dealership_id, p_subject: null,
    p_amount: row.amount, p_currency: row.currency, p_email: card.email || '',
    p_detail: { plan: row.plan, term: row.term, auto: true, dealership: row.name },
  });
  const payment = Array.isArray(opened) ? opened[0] : opened;
  if (error || !payment) return record('error', error?.message || 'Could not open the payment', null);

  if (card.provider === 'simulated') {
    // Test mode. The card numbers every provider uses for "declined" end in
    // 0002, so that one fails, which is how a failed renewal can be tried.
    if (platformProvider !== 'simulated') return record('error', 'A test-mode card cannot pay once payments are live', payment);
    if (card.last4 === '0002') return record('declined', 'Your card was declined (test card ending 0002).', payment);
    await db.from('payments').update({ provider: 'simulated', collected_by: 'platform' }).eq('id', payment.id);
    await settle(payment.reference, null);
    return record('paid', '', payment);
  }

  let route: Route;
  try { route = await platformRoute(card.provider); } catch (e) { return record('error', (e as Error).message, payment); }
  await db.from('payments').update({ provider: route.provider, collected_by: 'platform' }).eq('id', payment.id);

  const charged = card.provider === 'paystack'
    ? await paystackCharge(route.key, card.token, card.email, payment)
    : await flutterwaveCharge(route.key, card.token, card.email, payment);
  if (charged.card) {
    await db.from('plan_card_secrets').update({
      secret: await seal(JSON.stringify({ ...card, token: charged.card })), updated_at: new Date().toISOString(),
    }).eq('dealership_id', row.dealership_id);
  }
  if (charged.outcome !== 'paid') return record(charged.outcome, charged.message, payment);

  // Charged, by the provider's word on the charge. Settle on its word on the
  // payment, the same check every other payment gets.
  const c = await confirm(payment, route);
  if (!c) return record('pending', 'Charged, waiting for the provider to confirm.', payment);
  await settle(payment.reference, c.id);
  return record('paid', '', payment);
}

/** Everyone due today, one at a time, then the emails that go with it. */
async function runRenewals() {
  const { data: due, error } = await db.rpc('plan_renewals_due');
  if (error) throw new Error(error.message);
  const { provider } = await platformSettings();
  const tally: Record<string, number> = {};
  for (const row of due ?? []) {
    const outcome = await renewOne(row, provider).catch(async (e) => {
      console.error('payments: renewal failed', row.dealership_id, (e as Error).message);
      await db.from('plan_renewals').insert({
        dealership_id: row.dealership_id, period_ends: row.period_ends, outcome: 'error',
        message: String((e as Error).message).slice(0, 300), amount: row.amount, currency: row.currency,
      });
      return 'error';
    });
    tally[outcome] = (tally[outcome] || 0) + 1;
  }
  // The renewal emails come out of what was just written down, and accounts
  // closed 90 days ago are deleted, on the same daily run.
  if (SWEEP_SECRET) {
    for (const fn of ['notify', 'account']) {
      await fetch(`${SUPABASE_URL}/functions/v1/${fn}?sweep=${encodeURIComponent(SWEEP_SECRET)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      }).catch(() => {});
    }
  }
  return { tried: (due ?? []).length, ...tally, retryDays: RETRY_DAYS };
}

// ── Where a dealership takes direct bank transfers ─────────────────────────
/**
 * Checked with the bank through the platform's Paystack when it can be: the
 * account name then comes from the bank, not from whoever typed it, which is
 * what a buyer checks before sending millions. Without Paystack it is kept
 * as typed and shown to buyers as unconfirmed.
 */
async function saveTransferAccount(dealershipId: string, p: Record<string, any>) {
  const accountNumber = String(p.accountNumber || '').replace(/\s+/g, '');
  if (!/^\d{6,20}$/.test(accountNumber)) throw new Error('That account number looks wrong. Digits only.');
  const bankCode = String(p.bankCode || '').trim();
  let bankName = String(p.bankName || '').trim();
  let accountName = String(p.accountName || '').trim();
  let verified = false;

  const { secret } = await platformKeys('paystack');
  if (secret && bankCode) {
    accountName = await resolveAccount(bankCode, accountNumber);
    verified = Boolean(accountName);
    const banks = await payoutBanks().catch(() => []);
    bankName = banks.find((b: { code: string }) => b.code === bankCode)?.name || bankName;
  }
  if (!bankName) throw new Error('Which bank is it with?');
  if (!accountName) throw new Error('What name is the account in?');

  const row = {
    dealership_id: dealershipId, bank_name: bankName, bank_code: bankCode || null,
    account_number: accountNumber, account_name: accountName, verified,
    enabled: p.enabled !== false, updated_at: new Date().toISOString(),
  };
  const { error } = await db.from('dealer_transfer_accounts').upsert(row);
  if (error) throw new Error(error.message);

  // A change of bank details is how a stolen login steals money, so the
  // dealership hears about every one, at the address on file.
  await fetch(`${SUPABASE_URL}/functions/v1/notify`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'transfer_changed', dealershipId }),
  }).catch(() => {});
  return row;
}

// ── Entry ──────────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    // Read the raw body once — signature verification needs the exact bytes
    // that were signed, not a re-serialised version of the parsed JSON.
    const rawBody = await req.text();
    let payload: any = {};
    try { payload = JSON.parse(rawBody || '{}'); } catch { payload = {}; }

    // The daily renewal run, poked by pg_cron with the sweep secret in the
    // address. Checked before the webhook branch below, which would otherwise
    // take a body with no action for a provider's and refuse it.
    const sweepKey = new URL(req.url).searchParams.get('sweep');
    if (sweepKey !== null) {
      if (!SWEEP_SECRET || !sameSecret(sweepKey, SWEEP_SECRET)) return json({ error: 'Not for you' }, 403);
      return json(await runRenewals());
    }

    // A provider webhook: no action field, but an event shape we recognise.
    // This is the one request nobody asked us to expect, so it is the one we
    // trust least. A dealer's own account posts to …/payments?dealer=<id> and
    // is checked against that dealer's keys; anything else against Forecourt's.
    if (!payload.action) {
      const dealerId = new URL(req.url).searchParams.get('dealer');
      const paystackSig = req.headers.get('x-paystack-signature');
      const stripeSig = req.headers.get('stripe-signature');
      const flwHash = req.headers.get('verif-hash');
      const provider: Provider | null = paystackSig ? 'paystack' : stripeSig ? 'stripe' : flwHash ? 'flutterwave' : null;
      if (!provider) return json({ error: 'Signature check failed' }, 401);

      let key = '';
      let verified = false;
      if (dealerId) {
        const keys = await dealerKeys(dealerId).catch(() => null);
        if (keys) {
          key = keys.secret;
          verified = provider === 'paystack'
            ? await verifyPaystackSignature(rawBody, paystackSig, keys.secret)
            : provider === 'flutterwave'
              ? sameSecret(flwHash, keys.webhook)
              : await verifyStripeSignature(rawBody, stripeSig, keys.webhook);
        }
      } else {
        const own = await platformKeys(provider);
        key = own.secret;
        verified = provider === 'paystack'
          // Paystack has no separate webhook secret: the API key signs.
          ? await verifyPaystackSignature(rawBody, paystackSig, own.secret)
          : provider === 'flutterwave'
            ? sameSecret(flwHash, own.webhook)
            : await verifyStripeSignature(rawBody, stripeSig, own.webhook);
      }
      if (!verified) return json({ error: 'Signature check failed' }, 401);

      const rawReference =
        payload?.data?.reference                                  // Paystack
        ?? payload?.data?.tx_ref                                  // Flutterwave
        ?? payload?.data?.object?.client_reference_id             // Stripe
        ?? payload?.data?.object?.metadata?.reference;
      // A Flutterwave transfer account carries its own reference (FC-…-BT1);
      // the payment it belongs to is the part before that.
      const reference = rawReference ? baseReference(String(rawReference)) : rawReference;
      const succeeded =
        payload?.event === 'charge.success'
        || payload?.type === 'checkout.session.completed'
        || payload?.type === 'payment_intent.succeeded'
        // Flutterwave's own wording. The status here is never acted on
        // directly — confirm() asks Flutterwave itself before anything settles.
        || (payload?.event === 'charge.completed' && payload?.data?.status === 'successful');

      if (reference && succeeded) {
        const payment = await loadPayment(reference).catch(() => null);
        // Only a payment taken through the account this webhook speaks for.
        const ours = payment && payment.provider === provider && (dealerId
          ? payment.collected_by === 'dealer' && payment.dealership_id === dealerId
          : payment.collected_by !== 'dealer');
        if (ours && !ALLOW_TEST_KEYS && isTestKey(provider, key)) {
          console.warn('payments: webhook from a test key ignored', { reference, provider });
        } else if (ours) {
          // Belt and braces even with a verified signature: ask the provider
          // directly, and settle only for the amount and currency owed.
          const c = await confirm(payment, { provider, key, collectedBy: dealerId ? 'dealer' : 'platform' });
          if (c) await settle(reference, c.id, c.card ?? null);
        }
      }
      return json({ received: true });
    }

    const { action } = payload;

    // Setting up how a dealer is paid works whether or not Forecourt is live —
    // a dealer should be ready before the first real customer arrives.
    if (action === 'payout_banks' || action === 'payout_resolve') {
      // Both spend the platform's Paystack key, so both are for a dealership
      // setting up its own details, or for staff. Open to anyone, the lookup
      // was a free way to find the name on any bank account; open to any
      // signed-in role, it still had no limit.
      const caller = await callerOf(req);
      const setsUp = caller && (caller.role === 'platform' || (caller.role === 'dealer' && caller.dealershipId));
      if (!setsUp) return json({ error: 'Sign in to your dealership to check an account.' }, 401);
      if (action === 'payout_banks') return json({ banks: await payoutBanks() });
      if (!(await lookupsAllowed(caller.userId, req))) return SLOW_DOWN('account lookups');
      return json({ accountName: await resolveAccount(String(payload.bankCode || ''), String(payload.accountNumber || '')) });
    }
    // The platform's own keys. Staff only, and never readable back — the
    // status call returns four characters and where the key came from.
    if (['platform_keys', 'platform_keys_save', 'platform_keys_clear'].includes(action)) {
      if (!(await isStaff(req))) return json({ error: 'Only platform staff can change these.' }, 403);
      if (action === 'platform_keys') return json({ keys: await platformKeyStatus() });
      if (action === 'platform_keys_save') {
        if (!PLATFORM_PROVIDERS.includes(payload.provider)) return json({ error: 'The platform bills through Paystack or Flutterwave.' }, 400);
        await savePlatformKeys(String(payload.provider || ''), payload.secretKey, payload.webhookSecret, payload.publicKey);
        return json({ keys: await platformKeyStatus() });
      }
      await clearPlatformKeys(String(payload.provider || ''));
      return json({ keys: await platformKeyStatus() });
    }

    // Staff can run today's renewals now rather than wait for the morning.
    if (action === 'renew_now') {
      if (!(await isStaff(req))) return json({ error: 'Only platform staff can run renewals.' }, 403);
      return json(await runRenewals());
    }

    if (['transfer_account', 'transfer_account_clear'].includes(action)) {
      const dealershipId = String(payload.dealershipId || '');
      if (!dealershipId || !(await mayManage(req, dealershipId))) return json({ error: 'Only this dealership can change its bank details.' }, 403);
      if (action === 'transfer_account') {
        const caller = await callerOf(req);
        if (caller && !(await lookupsAllowed(caller.userId, req))) return SLOW_DOWN('account lookups');
        return json({ account: await saveTransferAccount(dealershipId, payload) });
      }
      await db.from('dealer_transfer_accounts').delete().eq('dealership_id', dealershipId);
      return json({ account: null });
    }

    if (['payout_bank', 'payout_keys', 'payout_clear'].includes(action)) {
      const dealershipId = String(payload.dealershipId || '');
      if (!dealershipId || !(await mayManage(req, dealershipId))) return json({ error: 'Only this dealership can change how it gets paid.' }, 403);
      if (action === 'payout_bank') {
        const caller = await callerOf(req);
        if (caller && !(await lookupsAllowed(caller.userId, req))) return SLOW_DOWN('account lookups');
        return json({ payout: await payIntoBank(dealershipId, String(payload.bankCode || ''), String(payload.accountNumber || '')) });
      }
      if (action === 'payout_keys') {
        return json({ payout: await useOwnKeys(dealershipId, String(payload.provider || ''), payload.secretKey, payload.webhookSecret, payload.publicKey) });
      }
      await clearPayout(dealershipId);
      return json({ payout: null });
    }

    const settings = await platformSettings();
    if (settings.provider === 'simulated') {
      return json({ error: 'No payment provider is connected — the app settles these itself.' }, 400);
    }

    const { reference, returnUrl } = payload;
    if (!reference || typeof reference !== 'string' || reference.length > 64) return json({ error: 'A reference is required' }, 400);
    // Open to shoppers, so limited: generous per connection, since a whole
    // mobile network can share one address, and tighter per payment.
    const ip = await ipKey(req);

    if (action === 'methods') {
      if (!(await underLimit(`methods:ip:${ip}`, 3600, 600))) return SLOW_DOWN('requests');
      const payment = await loadPayment(reference);
      return json(methodsFor(await routeFor(payment, settings.provider), payment));
    }

    // Paid yet? Read from the database only, so the transfer screen can ask
    // every few seconds without spending a call to the provider each time.
    if (action === 'status') {
      if (!(await underLimit(`status:ip:${ip}`, 3600, 3000)) || !(await underLimit(`status:ref:${reference}`, 3600, 1500))) {
        return SLOW_DOWN('checks');
      }
      const payment = await loadPayment(reference);
      return json({ status: payment.status, reference });
    }

    // A one-time account to transfer into, shown on Forecourt's own sheet.
    // Asked again for the same payment, it hands back the account already
    // made while it is still open, so closing and reopening the sheet shows
    // the same number. A fresh one is made only once the last has run out.
    if (action === 'transfer_start') {
      if (!(await underLimit(`transfer:ip:${ip}`, 3600, 60)) || !(await underLimit(`transfer:ref:${reference}`, 3600, 15))) {
        return SLOW_DOWN('transfer accounts');
      }
      const payment = await loadPayment(reference);
      if (payment.status === 'paid') return json({ status: 'paid', reference });
      if (payment.status !== 'pending') return json({ error: 'That payment can no longer be made. Start again from the car.' }, 409);
      const owing = await stillOwing(payment);
      if (owing !== null && (owing <= 0.5 || Number(payment.amount) > owing + 0.5)) {
        await db.from('payments').update({ status: 'failed' }).eq('id', payment.id).eq('status', 'pending');
        return json({ error: 'This has already been paid. Check your orders before paying again.' }, 409);
      }
      const route = await routeFor(payment, settings.provider);
      if (!methodsFor(route, payment).inline.transfer) {
        return json({ error: 'A transfer on this page is not available for this payment. Pay by card instead.' }, 400);
      }

      const existing = payment.detail?.transfer;
      // Open while Flutterwave's own expiry is ahead; with none given, reused
      // for half an hour, then replaced by a new one.
      const age = existing?.createdAt ? Date.now() - Date.parse(existing.createdAt) : Infinity;
      const stillOpen = existing?.accountNumber
        && (existing.expiresAt ? Date.parse(existing.expiresAt) > Date.now() + 30_000 : age < 30 * 60_000);
      if (stillOpen && Number(existing.amount) >= Number(payment.amount)) return json({ account: existing });

      // Money may have reached an earlier account just as it closed.
      if (existing) {
        const c = await confirm(payment, route);
        if (c) {
          await settle(reference, c.id, null);
          return json({ status: 'paid', reference });
        }
      }
      const refs: string[] = payment.detail?.transfer_refs ?? [];
      if (refs.length >= MAX_TRANSFER_ACCOUNTS) {
        return json({ error: 'Too many account numbers for one payment. Close this and start the payment again.' }, 429);
      }
      const txRef = `${reference}-BT${refs.length + 1}`;
      const account = await flutterwaveTransferAccount(payment, route.key, txRef);
      await db.from('payments').update({
        provider: route.provider, collected_by: route.collectedBy,
        detail: {
          ...(payment.detail ?? {}), method: 'transfer', transfer: account, transfer_refs: [...refs, txRef],
          ...(isTestKey(route.provider, route.key) ? { test_mode: true } : {}),
        },
      }).eq('id', payment.id);
      return json({ account });
    }

    if (action === 'checkout') {
      if (!SITE_URL) {
        return json({ error: 'SITE_URL is not set on the payments function, so a checkout has nowhere safe to come back to. Set it in Supabase (Edge Functions, Secrets).' }, 503);
      }
      if (!(await underLimit(`checkout:ip:${ip}`, 3600, 120)) || !(await underLimit(`checkout:ref:${reference}`, 3600, 20))) {
        return SLOW_DOWN('checkout attempts');
      }
      const payment = await loadPayment(reference);
      if (payment.status !== 'pending') {
        return json({ error: payment.status === 'paid' ? 'That payment is already settled' : 'That payment can no longer be made. Start again from the car.' }, 409);
      }
      // Paid already by another checkout since this one was opened: stopped
      // here, before a buyer is charged twice for one car.
      const owing = await stillOwing(payment);
      if (owing !== null && (owing <= 0.5 || Number(payment.amount) > owing + 0.5)) {
        await db.from('payments').update({ status: 'failed' }).eq('id', payment.id).eq('status', 'pending');
        return json({ error: 'This has already been paid. Check your orders before paying again.' }, 409);
      }
      const method: Method = payload.method === 'transfer' ? 'transfer' : 'card';

      const route = await routeFor(payment, settings.provider);
      const can = methodsFor(route, payment);
      if (!can[method]) {
        return json({
          error: method === 'transfer'
            ? `Bank transfer isn't available for this payment through ${PROVIDER_NAME[route.provider]}. Pay by card, or ask the dealership for their account details.`
            : `${PROVIDER_NAME[route.provider]} can't take more than ${PAYSTACK_MAX.toLocaleString('en-US')} in one payment. Pay the dealership directly by bank transfer instead.`,
        }, 400);
      }

      // Keeping the card is the dealer's choice, made on the payment screen,
      // and only means anything for a plan paid by card.
      const keepIt = payment.kind === 'plan' && method === 'card' && payload.saveCard === true;

      // A Flutterwave card in its popup over Forecourt: the settings, not a URL.
      // The browser's word that it went through is never trusted; the sheet
      // asks "verify" afterwards, and the webhook settles it either way.
      if (method === 'card' && payload.inline === true && can.inline.card) {
        await db.from('payments').update({
          provider: route.provider, collected_by: route.collectedBy,
          detail: {
            ...(payment.detail ?? {}), method, save_card: keepIt, card_popup: true,
            ...(isTestKey(route.provider, route.key) ? { test_mode: true } : {}),
          },
        }).eq('id', payment.id);
        return json({ inline: flutterwaveInline(payment, route), provider: route.provider });
      }

      const back = safeReturn(returnUrl, reference);
      let url: string;
      let sessions = stripeSessionsOf(payment);
      try {
        if (route.provider === 'paystack') url = await paystackCheckout(payment, back, route, settings.commission, method);
        else if (route.provider === 'flutterwave') url = await flutterwaveCheckout(payment, back, route.key, method);
        else {
          const s = await stripeCheckout(payment, back, route.key);
          url = s.url;
          sessions = [...sessions, s.id].slice(-10);
        }
      } catch (err) {
        if (!(err instanceof AlreadyPaid)) throw err;
        const c = await confirm(payment, route);
        if (c) await settle(reference, c.id, c.card ?? null);
        return json({ error: err.message }, 409);
      }

      await db.from('payments').update({
        provider: route.provider, collected_by: route.collectedBy,
        detail: {
          ...(payment.detail ?? {}), method, save_card: keepIt,
          ...(route.provider === 'stripe' ? { stripe_sessions: sessions } : {}),
          // Only reachable on a staging copy that allows sandbox keys.
          ...(isTestKey(route.provider, route.key) ? { test_mode: true } : {}),
        },
      }).eq('id', payment.id);
      return json({ url, provider: route.provider });
    }

    if (action === 'verify') {
      // Per payment: the transfer screen asks once a minute for up to an hour,
      // on top of the return page and the card popup.
      if (!(await underLimit(`verify:ip:${ip}`, 3600, 600)) || !(await underLimit(`verify:ref:${reference}`, 3600, 120))) {
        return SLOW_DOWN('checks');
      }
      const payment = await loadPayment(reference);
      if (payment.status === 'paid') {
        // Paid but never applied, by an older version that failed half-way:
        // applied now.
        if (!payment.applied_at) await settle(reference, payment.detail?.provider_reference ?? null);
        return json({ status: 'paid', reference });
      }
      if (!['pending', 'failed'].includes(payment.status)) return json({ status: payment.status, reference });
      const c = await confirm(payment, await routeOfPayment(payment));
      if (c) await settle(reference, c.id, c.card ?? null);
      return json({ status: c ? 'paid' : 'pending', reference });
    }

    if (action === 'refund') {
      const payment = await loadPayment(reference);
      if (!payment.dealership_id || !(await mayManage(req, payment.dealership_id))) return json({ error: 'Not your payment to refund' }, 403);
      // A plan is paid to the platform. Refunding one from here sent the
      // dealer's money back and left the plan running, so it can't be:
      // a plan refund is the platform team's, and they end the plan with it.
      if (payment.kind === 'plan') {
        return json({ error: 'Plan payments are refunded by the platform team, not from here. Get in touch with support.' }, 403);
      }
      // Refunding is a retry of one already under way, or a fresh one.
      if (!['paid', 'refunding'].includes(payment.status)) return json({ error: 'Only a settled payment can be refunded' }, 409);
      if (payment.provider === 'transfer') {
        return json({ error: 'That was a bank transfer to you. Send it back from your bank, then mark it refunded.' }, 409);
      }

      await refund(payment, await routeOfPayment(payment));
      return json({ refunded: true, reference });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
