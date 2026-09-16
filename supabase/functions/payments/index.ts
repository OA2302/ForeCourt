/**
 * Forecourt payments — the server half.
 *
 * Deploy:   supabase functions deploy payments --no-verify-jwt
 * Secrets:  supabase secrets set PAYSTACK_SECRET_KEY=sk_live_…
 *      or:  supabase secrets set STRIPE_SECRET_KEY=sk_live_… STRIPE_WEBHOOK_SECRET=whsec_…
 * Webhook:  point Paystack/Stripe at  <project>.functions.supabase.co/payments
 * Then flip the provider in the Forecourt platform console.
 *
 * Until a key is set the platform stays in simulated mode and never calls this
 * function at all — which is why the app works end to end with no account.
 *
 * Four things arrive here:
 *   { action: "checkout", reference, returnUrl }  → a hosted checkout URL
 *   { action: "verify", reference }               → settle from the provider's word
 *   { action: "refund", reference }                → refund a settled payment
 *   a provider webhook POST                        → settle from theirs, unprompted
 *
 * The client can never mark a payment paid once a real provider is connected:
 * settle_payment() in Postgres refuses, and only this function holds the
 * service-role key that bypasses it. A webhook is only ever acted on after its
 * signature is verified against the provider's own secret — the body is never
 * trusted just because it arrived shaped like an event; anyone can find this
 * URL and POST to it. Refunding is further gated to the dealership that owns
 * the payment, or platform staff, checked from the caller's own session.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const PAYSTACK_KEY = Deno.env.get('PAYSTACK_SECRET_KEY') ?? '';
const STRIPE_KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
// Stripe signs webhooks with a *second*, separate secret handed out when you
// register the endpoint in the Stripe dashboard — not the API key above.
const STRIPE_WEBHOOK_SECRET = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';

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

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
const hmac = async (secret: string, message: string, hash: 'SHA-256' | 'SHA-512') => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
};

/**
 * Paystack signs the raw request body with your secret key (HMAC-SHA512) and
 * sends the result as x-paystack-signature. No separate webhook secret exists
 * for Paystack — the API key doubles as the signing key.
 */
async function verifyPaystackSignature(rawBody: string, signature: string | null) {
  if (!signature || !PAYSTACK_KEY) return false;
  return (await hmac(PAYSTACK_KEY, rawBody, 'SHA-512')) === signature;
}

/**
 * Stripe's header looks like `t=<unix seconds>,v1=<hex hmac>`. The signed
 * message is "<timestamp>.<raw body>", HMAC-SHA256'd with the webhook signing
 * secret — a different value from the API key, generated when the endpoint is
 * registered. A stale timestamp is rejected too, so a captured signature
 * cannot be replayed indefinitely.
 */
async function verifyStripeSignature(rawBody: string, header: string | null) {
  if (!header || !STRIPE_WEBHOOK_SECRET) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  const { t: timestamp, v1 } = parts;
  if (!timestamp || !v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false; // 5 minute tolerance
  return (await hmac(STRIPE_WEBHOOK_SECRET, `${timestamp}.${rawBody}`, 'SHA-256')) === v1;
}

async function activeProvider(): Promise<string> {
  const { data } = await db.from('platform_settings').select('payments_provider').eq('id', 1).maybeSingle();
  return data?.payments_provider ?? 'simulated';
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

/** The other write that matters, and the one that was missing entirely. */
async function refund(payment: any, provider: string) {
  if (provider === 'paystack') await paystackRefund(payment.reference);
  else if (provider === 'stripe') await stripeRefund(payment.reference);
  else throw new Error(`Cannot refund through provider: ${provider}`);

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
async function paystackCheckout(payment: any, returnUrl: string) {
  const res = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${PAYSTACK_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: payment.email || 'customer@forecourt.app',
      amount: minor(payment.amount),
      currency: payment.currency,
      reference: payment.reference,
      callback_url: returnUrl,
      metadata: { kind: payment.kind, dealership_id: payment.dealership_id, ...payment.detail },
      // Where a dealership's own payout account is set, Paystack splits to it.
      ...(payment.detail?.subaccount ? { subaccount: payment.detail.subaccount } : {}),
    }),
  });
  const body = await res.json();
  if (!body.status) throw new Error(body.message || 'Paystack refused the transaction');
  return body.data.authorization_url as string;
}

async function paystackVerify(reference: string) {
  const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${PAYSTACK_KEY}` },
  });
  const body = await res.json();
  return body?.data?.status === 'success' ? (body.data.id?.toString() ?? reference) : null;
}

/** Paystack refunds by transaction reference directly — no lookup needed. */
async function paystackRefund(transactionReference: string) {
  const res = await fetch('https://api.paystack.co/refund', {
    method: 'POST',
    headers: { Authorization: `Bearer ${PAYSTACK_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ transaction: transactionReference }),
  });
  const body = await res.json();
  if (!body.status) throw new Error(body.message || 'Paystack refused the refund');
}

// ── Stripe ─────────────────────────────────────────────────────────────────
async function stripeCheckout(payment: any, returnUrl: string) {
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
    headers: { Authorization: `Bearer ${STRIPE_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body.url as string;
}

async function findStripeSession(reference: string) {
  const res = await fetch(
    `https://api.stripe.com/v1/checkout/sessions?limit=1&client_reference_id=${encodeURIComponent(reference)}`,
    { headers: { Authorization: `Bearer ${STRIPE_KEY}` } },
  );
  const body = await res.json();
  return body?.data?.[0] ?? null;
}

async function stripeVerify(reference: string) {
  const session = await findStripeSession(reference);
  return session?.payment_status === 'paid' ? session.id : null;
}

/** A Checkout Session cannot be refunded directly — its payment_intent can. */
async function stripeRefund(reference: string) {
  const session = await findStripeSession(reference);
  if (!session?.payment_intent) throw new Error('Could not find the original Stripe payment to refund');

  const res = await fetch('https://api.stripe.com/v1/refunds', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STRIPE_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ payment_intent: session.payment_intent }),
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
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

    const provider = await activeProvider();

    // A provider webhook: no action field, but an event shape we recognise.
    // This is the one request nobody asked us to expect, so it is the one we
    // trust least — the body is only acted on once its signature checks out
    // against the secret only Forecourt and the provider know.
    if (!payload.action) {
      const verified = provider === 'paystack'
        ? await verifyPaystackSignature(rawBody, req.headers.get('x-paystack-signature'))
        : provider === 'stripe'
          ? await verifyStripeSignature(rawBody, req.headers.get('stripe-signature'))
          : false;
      if (!verified) return json({ error: 'Signature check failed' }, 401);

      const reference =
        payload?.data?.reference                                  // Paystack
        ?? payload?.data?.object?.client_reference_id             // Stripe
        ?? payload?.data?.object?.metadata?.reference;

      const succeeded =
        payload?.event === 'charge.success'
        || payload?.type === 'checkout.session.completed'
        || payload?.type === 'payment_intent.succeeded';

      if (reference && succeeded) {
        // Belt and braces even with a verified signature: never trust the
        // event body for the amount, ask the provider directly.
        const confirmed = provider === 'paystack'
          ? await paystackVerify(reference)
          : provider === 'stripe' ? await stripeVerify(reference) : null;
        if (confirmed) await settle(reference, confirmed);
      }
      return json({ received: true });
    }

    if (provider === 'simulated') {
      return json({ error: 'No payment provider is connected — the app settles these itself.' }, 400);
    }

    const { action, reference, returnUrl } = payload;
    if (!reference) return json({ error: 'A reference is required' }, 400);

    if (action === 'checkout') {
      const payment = await loadPayment(reference);
      if (payment.status === 'paid') return json({ error: 'That payment is already settled' }, 409);

      const back = returnUrl ?? `${req.headers.get('origin') ?? ''}/pay/return?reference=${reference}`;
      const url = provider === 'paystack'
        ? await paystackCheckout(payment, back)
        : await stripeCheckout(payment, back);

      await db.from('payments').update({ provider }).eq('id', payment.id);
      return json({ url, provider });
    }

    if (action === 'verify') {
      const confirmed = provider === 'paystack'
        ? await paystackVerify(reference)
        : await stripeVerify(reference);
      if (confirmed) await settle(reference, confirmed);
      return json({ status: confirmed ? 'paid' : 'pending', reference });
    }

    if (action === 'refund') {
      const caller = await callerOf(req);
      if (!caller) return json({ error: 'Sign in required' }, 401);

      const payment = await loadPayment(reference);
      if (payment.status !== 'paid') return json({ error: 'Only a settled payment can be refunded' }, 409);

      const authorised = caller.role === 'platform' || (caller.role === 'dealer' && caller.dealershipId === payment.dealership_id);
      if (!authorised) return json({ error: 'Not your payment to refund' }, 403);

      await refund(payment, provider);
      return json({ refunded: true, reference });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
