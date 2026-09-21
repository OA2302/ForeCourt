/**
 * Forecourt payments — the server half.
 *
 * Deploy:   supabase functions deploy payments --no-verify-jwt
 * Secrets:  supabase secrets set PAYSTACK_SECRET_KEY=sk_live_…
 *      or:  supabase secrets set STRIPE_SECRET_KEY=sk_live_… STRIPE_WEBHOOK_SECRET=whsec_…
 * Optional: PAYMENT_KEYS_SECRET — any long random string; locks away the keys
 *           dealers paste in. Set it once and never change it (falls back to
 *           the service-role key if unset).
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
 *   { action: "checkout", reference, returnUrl }  → a hosted checkout URL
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
 * settled once the provider itself confirms the amount and currency owed.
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
// Flutterwave does not sign its webhooks. It sends back, verbatim, whatever
// string you typed into its dashboard, in a verif-hash header — so this is a
// shared password compared in constant time, not a signature.
const FLUTTERWAVE_HASH = Deno.env.get('FLUTTERWAVE_WEBHOOK_HASH') ?? '';
const VAULT_SECRET = Deno.env.get('PAYMENT_KEYS_SECRET') || SERVICE_KEY;
// Paying out into a bank uses Forecourt's own Paystack, which settles in one
// country's currency — Nigeria's, unless Forecourt's Paystack is elsewhere.
const PAYOUT_CURRENCY = (Deno.env.get('PAYSTACK_CURRENCY') || 'NGN').toUpperCase();
const PAYSTACK_COUNTRY: Record<string, string> = { NGN: 'nigeria', GHS: 'ghana', KES: 'kenya', ZAR: 'south africa' };
// Paystack won't take more than this in one payment, in any currency.
const PAYSTACK_MAX = 10_000_000;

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
let vaultKey: CryptoKey | null = null;
async function vault() {
  vaultKey ??= await crypto.subtle.importKey(
    'raw', await crypto.subtle.digest('SHA-256', enc.encode(`forecourt-payment-keys:${VAULT_SECRET}`)),
    'AES-GCM', false, ['encrypt', 'decrypt'],
  );
  return vaultKey;
}
const b64 = (u8: Uint8Array) => btoa(String.fromCharCode(...u8));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function seal(plain: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await vault(), enc.encode(plain)));
  return `v1:${b64(iv)}:${b64(sealed)}`;
}
async function unseal(stored: string) {
  const [, iv, body] = stored.split(':');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await vault(), unb64(body)));
}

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
  return (await hmac(key, rawBody, 'SHA-512')) === signature;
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
  return (await hmac(secret, `${timestamp}.${rawBody}`, 'SHA-256')) === v1;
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
};

const PROVIDER_NAME: Record<string, string> = { paystack: 'Paystack', stripe: 'Stripe', flutterwave: 'Flutterwave' };
const ENV_KEYS: Record<string, string> = { paystack: PAYSTACK_KEY, stripe: STRIPE_KEY, flutterwave: FLUTTERWAVE_KEY };
const ENV_HOOKS: Record<string, string> = { paystack: PAYSTACK_KEY, stripe: STRIPE_WEBHOOK_SECRET, flutterwave: FLUTTERWAVE_HASH };
const KEYED_PROVIDERS: Provider[] = ['paystack', 'stripe', 'flutterwave'];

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
  const { secret } = await platformKeys(provider);
  if (secret) return { provider: provider as Provider, key: secret, collectedBy: 'platform' };
  throw new Error(`The ${PROVIDER_NAME[provider] ?? provider} key isn't set up yet — add it in the platform console under Payments.`);
}

/** Decided fresh for every checkout, from what the dealership has set up — never from the browser. */
async function routeFor(payment: Record<string, any>, platformProvider: string): Promise<Route> {
  if (payment.kind === 'plan' || !payment.dealership_id) return await platformRoute(platformProvider);
  const { data: payout } = await db.from('dealer_payouts').select('*').eq('dealership_id', payment.dealership_id).maybeSingle();
  if (KEYED_PROVIDERS.includes(payout?.method)) {
    const keys = await dealerKeys(payment.dealership_id);
    if (keys) return { provider: payout.method, key: keys.secret, collectedBy: 'dealer' };
  }
  if (payout?.method === 'bank' && payout.subaccount_code) {
    const { secret } = await platformKeys('paystack');
    if (secret) return { provider: 'paystack', key: secret, collectedBy: 'platform', subaccount: payout.subaccount_code };
  }
  return await platformRoute(platformProvider);
}

/** The account a payment was actually taken through — to check or refund it with the same one. */
async function routeOfPayment(payment: Record<string, any>): Promise<Route> {
  if (payment.collected_by === 'dealer') {
    const keys = await dealerKeys(payment.dealership_id);
    if (!keys) throw new Error("This dealership's own payment keys have been removed, so this payment can't be checked here.");
    return { provider: payment.provider, key: keys.secret, collectedBy: 'dealer' };
  }
  return await platformRoute(payment.provider);
}

/** The one write that matters. Idempotent: a replayed webhook changes nothing. */
async function settle(reference: string, providerRef: string | null) {
  const payment = await loadPayment(reference);
  if (payment.status === 'paid') return payment;

  const { error } = await db
    .from('payments')
    .update({
      status: 'paid',
      settled_at: new Date().toISOString(),
      detail: { ...(payment.detail ?? {}), provider_reference: providerRef },
    })
    .eq('id', payment.id);
  if (error) throw new Error(error.message);

  // apply_payment moves the order, booking or subscription along.
  const { error: applyError } = await db.rpc('apply_payment', { p_payment: payment.id });
  if (applyError) throw new Error(applyError.message);

  return { ...payment, status: 'paid' };
}

/** What the provider says was paid — settled only when it is exactly what was owed. */
type Confirmed = { id: string; amount: number; currency: string } | null;
const matches = (payment: Record<string, any>, c: Confirmed) =>
  Boolean(c && c.amount === minor(payment.amount) && c.currency.toUpperCase() === String(payment.currency).toUpperCase());

const VERIFY: Record<Provider, (reference: string, key: string) => Promise<Confirmed>> = {
  paystack: paystackVerify, stripe: stripeVerify, flutterwave: flutterwaveVerify,
};

async function confirm(payment: Record<string, any>, route: Route) {
  const c = await VERIFY[route.provider](payment.reference, route.key);
  if (c && !matches(payment, c)) {
    console.error('payments: amount or currency did not match — not settled', { reference: payment.reference, confirmed: c });
    return null;
  }
  return c;
}

async function refund(payment: Record<string, any>, route: Route) {
  if (route.provider === 'paystack') await paystackRefund(payment.reference, route.key);
  else if (route.provider === 'flutterwave') await flutterwaveRefund(payment.reference, route.key);
  else await stripeRefund(payment.reference, route.key);

  const { error } = await db
    .from('payments')
    .update({ status: 'refunded', refunded_at: new Date().toISOString() })
    .eq('id', payment.id);
  if (error) throw new Error(error.message);

  const table = payment.kind === 'order' ? 'orders' : payment.kind === 'booking' ? 'bookings' : null;
  if (table) {
    // amount_paid back to zero so the balance owed is correct again if the
    // order stays open rather than being cancelled alongside the refund.
    const { error: rowErr } = await db.from(table).update({ payment_status: 'refunded', amount_paid: 0 }).eq('id', payment.subject_id);
    if (rowErr) throw new Error(rowErr.message);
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

async function paystackCheckout(payment: Record<string, any>, returnUrl: string, route: Route, commission: number) {
  const data = await paystack(route.key, '/transaction/initialize', {
    method: 'POST',
    body: JSON.stringify({
      email: payment.email || 'customer@forecourt.app',
      amount: minor(payment.amount),
      currency: payment.currency,
      reference: payment.reference,
      callback_url: returnUrl,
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
  return d?.status === 'success' ? { id: String(d.id ?? reference), amount: Number(d.amount), currency: String(d.currency) } : null;
}

/** Paystack refunds by transaction reference directly — no lookup needed. */
async function paystackRefund(transactionReference: string, key: string) {
  await paystack(key, '/refund', { method: 'POST', body: JSON.stringify({ transaction: transactionReference }) });
}

// ── Stripe ─────────────────────────────────────────────────────────────────
async function stripeCheckout(payment: Record<string, any>, returnUrl: string, key: string) {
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

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body.url as string;
}

async function findStripeSession(reference: string, key: string) {
  const res = await fetch(
    `https://api.stripe.com/v1/checkout/sessions?limit=1&client_reference_id=${encodeURIComponent(reference)}`,
    { headers: { Authorization: `Bearer ${key}` } },
  );
  const body = await res.json();
  return body?.data?.[0] ?? null;
}

async function stripeVerify(reference: string, key: string): Promise<Confirmed> {
  const s = await findStripeSession(reference, key);
  return s?.payment_status === 'paid' ? { id: s.id, amount: Number(s.amount_total), currency: String(s.currency) } : null;
}

/** A Checkout Session cannot be refunded directly — its payment_intent can. */
async function stripeRefund(reference: string, key: string) {
  const session = await findStripeSession(reference, key);
  if (!session?.payment_intent) throw new Error('Could not find the original Stripe payment to refund');

  const res = await fetch('https://api.stripe.com/v1/refunds', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ payment_intent: session.payment_intent }),
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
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

async function flutterwaveCheckout(payment: Record<string, any>, returnUrl: string, key: string) {
  const data = await flutterwave(key, '/payments', {
    method: 'POST',
    body: JSON.stringify({
      tx_ref: payment.reference,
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

async function flutterwaveVerify(reference: string, key: string): Promise<Confirmed> {
  const d = await flutterwaveTransaction(reference, key);
  if (d?.status !== 'successful') return null;
  return { id: String(d.id ?? reference), amount: minor(Number(d.amount)), currency: String(d.currency) };
}

async function flutterwaveRefund(reference: string, key: string) {
  const d = await flutterwaveTransaction(reference, key);
  if (!d?.id) throw new Error('Could not find the original Flutterwave payment to refund');
  await flutterwave(key, `/transactions/${d.id}/refund`, { method: 'POST', body: JSON.stringify({ amount: Number(d.amount) }) });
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

async function payoutBanks() {
  const key = await needPlatformPaystack();
  const country = PAYSTACK_COUNTRY[PAYOUT_CURRENCY] || 'nigeria';
  const rows = await paystack(key, `/bank?country=${encodeURIComponent(country)}&currency=${PAYOUT_CURRENCY}&perPage=200`);
  return (rows || [])
    .filter((b: Record<string, unknown>) => b.active !== false && !b.is_deleted)
    .map((b: Record<string, unknown>) => ({ code: String(b.code), name: String(b.name) }));
}

async function resolveAccount(bankCode: string, accountNumber: string) {
  const key = await needPlatformPaystack();
  if (!/^\d{6,20}$/.test(accountNumber)) throw new Error('That account number looks wrong — digits only.');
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
async function checkKeys(provider: string, secretKey: string, webhookSecret: string) {
  const key = String(secretKey || '').trim();
  const whsec = String(webhookSecret || '').trim();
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
  const ok = provider === 'paystack'
    ? await fetch('https://api.paystack.co/balance', { headers: { Authorization: `Bearer ${key}` } }).then((r) => r.json()).then((b) => Boolean(b?.status)).catch(() => false)
    : provider === 'flutterwave'
      ? await fetch('https://api.flutterwave.com/v3/subaccounts?page=1', { headers: { Authorization: `Bearer ${key}` } }).then((r) => r.json()).then((b) => b?.status === 'success').catch(() => false)
      : await fetch('https://api.stripe.com/v1/balance', { headers: { Authorization: `Bearer ${key}` } }).then((r) => r.ok).catch(() => false);
  if (!ok) throw new Error(`${PROVIDER_NAME[provider]} didn't accept that key — copy it again from your dashboard.`);

  return {
    key,
    whsec,
    hint: key.slice(-4),
    live: provider === 'flutterwave' ? !/^FLWSECK_TEST/i.test(key) : key.includes('_live_'),
  };
}

/**
 * The platform's own key for a provider. Same checks, same vault, same
 * promise that it is never readable again — the only difference is that this
 * one collects for the platform rather than for one dealership.
 */
async function savePlatformKeys(provider: string, secretKey: string, webhookSecret: string) {
  const { key, whsec, hint, live } = await checkKeys(provider, secretKey, webhookSecret);

  const { error: secretErr } = await db.from('platform_payment_secrets').upsert({
    provider, secret_key: await seal(key), webhook_secret: whsec ? await seal(whsec) : null,
    updated_at: new Date().toISOString(),
  });
  if (secretErr) throw new Error(secretErr.message);

  const row = { provider, key_hint: hint, live, has_webhook: Boolean(whsec), updated_at: new Date().toISOString() };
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
  return KEYED_PROVIDERS.map((provider) => {
    const row = saved.get(provider);
    if (row) return { provider, source: 'console', hint: row.key_hint, live: row.live, hasWebhook: row.has_webhook, updatedAt: row.updated_at };
    const envKey = ENV_KEYS[provider];
    if (envKey) {
      return {
        provider, source: 'env', hint: envKey.slice(-4),
        live: provider === 'flutterwave' ? !/^FLWSECK_TEST/i.test(envKey) : envKey.includes('_live_'),
        hasWebhook: Boolean(ENV_HOOKS[provider]), updatedAt: null,
      };
    }
    return { provider, source: null, hint: null, live: null, hasWebhook: false, updatedAt: null };
  });
}

/** A dealer's own keys — checked with the provider before anything is kept, then sealed. */
async function useOwnKeys(dealershipId: string, provider: string, secretKey: string, webhookSecret: string) {
  const { key, whsec, hint, live } = await checkKeys(provider, secretKey, webhookSecret);

  const { error: secretErr } = await db.from('dealer_payment_secrets').upsert({
    dealership_id: dealershipId, secret_key: await seal(key), webhook_secret: whsec ? await seal(whsec) : null,
    updated_at: new Date().toISOString(),
  });
  if (secretErr) throw new Error(secretErr.message);
  const row = {
    dealership_id: dealershipId, method: provider, subaccount_code: null, bank_code: null, bank_name: null,
    account_last4: null, account_name: null, key_hint: hint, live,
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

// ── Entry ──────────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    // Read the raw body once — signature verification needs the exact bytes
    // that were signed, not a re-serialised version of the parsed JSON.
    const rawBody = await req.text();
    let payload: any = {};
    try { payload = JSON.parse(rawBody || '{}'); } catch { payload = {}; }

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

      const reference =
        payload?.data?.reference                                  // Paystack
        ?? payload?.data?.tx_ref                                  // Flutterwave
        ?? payload?.data?.object?.client_reference_id             // Stripe
        ?? payload?.data?.object?.metadata?.reference;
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
        if (ours) {
          // Belt and braces even with a verified signature: ask the provider
          // directly, and settle only for the amount and currency owed.
          const c = await confirm(payment, { provider, key, collectedBy: dealerId ? 'dealer' : 'platform' });
          if (c) await settle(reference, c.id);
        }
      }
      return json({ received: true });
    }

    const { action } = payload;

    // Setting up how a dealer is paid works whether or not Forecourt is live —
    // a dealer should be ready before the first real customer arrives.
    if (action === 'payout_banks') return json({ banks: await payoutBanks() });
    if (action === 'payout_resolve') {
      return json({ accountName: await resolveAccount(String(payload.bankCode || ''), String(payload.accountNumber || '')) });
    }
    // The platform's own keys. Staff only, and never readable back — the
    // status call returns four characters and where the key came from.
    if (['platform_keys', 'platform_keys_save', 'platform_keys_clear'].includes(action)) {
      if (!(await isStaff(req))) return json({ error: 'Only platform staff can change these.' }, 403);
      if (action === 'platform_keys') return json({ keys: await platformKeyStatus() });
      if (action === 'platform_keys_save') {
        await savePlatformKeys(String(payload.provider || ''), payload.secretKey, payload.webhookSecret);
        return json({ keys: await platformKeyStatus() });
      }
      await clearPlatformKeys(String(payload.provider || ''));
      return json({ keys: await platformKeyStatus() });
    }

    if (['payout_bank', 'payout_keys', 'payout_clear'].includes(action)) {
      const dealershipId = String(payload.dealershipId || '');
      if (!dealershipId || !(await mayManage(req, dealershipId))) return json({ error: 'Only this dealership can change how it gets paid.' }, 403);
      if (action === 'payout_bank') {
        return json({ payout: await payIntoBank(dealershipId, String(payload.bankCode || ''), String(payload.accountNumber || '')) });
      }
      if (action === 'payout_keys') {
        return json({ payout: await useOwnKeys(dealershipId, String(payload.provider || ''), payload.secretKey, payload.webhookSecret) });
      }
      await clearPayout(dealershipId);
      return json({ payout: null });
    }

    const settings = await platformSettings();
    if (settings.provider === 'simulated') {
      return json({ error: 'No payment provider is connected — the app settles these itself.' }, 400);
    }

    const { reference, returnUrl } = payload;
    if (!reference) return json({ error: 'A reference is required' }, 400);

    if (action === 'checkout') {
      const payment = await loadPayment(reference);
      if (payment.status === 'paid') return json({ error: 'That payment is already settled' }, 409);

      const route = await routeFor(payment, settings.provider);
      if (route.provider === 'paystack' && Number(payment.amount) > PAYSTACK_MAX) {
        return json({
          error: `Paystack can't take more than ${PAYSTACK_MAX.toLocaleString('en-US')} in one payment. Ask the dealership about paying this by bank transfer.`,
        }, 400);
      }

      const back = returnUrl ?? `${req.headers.get('origin') ?? ''}/pay/return?reference=${reference}`;
      const url = route.provider === 'paystack'
        ? await paystackCheckout(payment, back, route, settings.commission)
        : route.provider === 'flutterwave'
          ? await flutterwaveCheckout(payment, back, route.key)
          : await stripeCheckout(payment, back, route.key);

      await db.from('payments').update({ provider: route.provider, collected_by: route.collectedBy }).eq('id', payment.id);
      return json({ url, provider: route.provider });
    }

    if (action === 'verify') {
      const payment = await loadPayment(reference);
      if (payment.status === 'paid') return json({ status: 'paid', reference });
      const c = await confirm(payment, await routeOfPayment(payment));
      if (c) await settle(reference, c.id);
      return json({ status: c ? 'paid' : 'pending', reference });
    }

    if (action === 'refund') {
      const payment = await loadPayment(reference);
      if (payment.status !== 'paid') return json({ error: 'Only a settled payment can be refunded' }, 409);
      if (!payment.dealership_id || !(await mayManage(req, payment.dealership_id))) return json({ error: 'Not your payment to refund' }, 403);

      await refund(payment, await routeOfPayment(payment));
      return json({ refunded: true, reference });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
