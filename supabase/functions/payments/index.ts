/**
 * Forecourt payments — the server half.
 *
 * Deploy:   supabase functions deploy payments --no-verify-jwt
 * Secrets:  supabase secrets set PAYSTACK_SECRET_KEY=sk_live_…
 *      or:  supabase secrets set STRIPE_SECRET_KEY=sk_live_…
 * Webhook:  point Paystack/Stripe at  <project>.functions.supabase.co/payments
 * Then flip the provider in the Forecourt platform console.
 *
 * Until a key is set the platform stays in simulated mode and never calls this
 * function at all — which is why the app works end to end with no account.
 *
 * Three things arrive here:
 *   { action: "checkout", reference, returnUrl }  → a hosted checkout URL
 *   { action: "verify", reference }               → settle from the provider's word
 *   a provider webhook POST                        → settle from theirs, unprompted
 *
 * The client can never mark a payment paid once a real provider is connected:
 * settle_payment() in Postgres refuses, and only this function holds the
 * service-role key that bypasses it.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const PAYSTACK_KEY = Deno.env.get('PAYSTACK_SECRET_KEY') ?? '';
const STRIPE_KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? '';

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

async function stripeVerify(reference: string) {
  const res = await fetch(
    `https://api.stripe.com/v1/checkout/sessions?limit=1&client_reference_id=${encodeURIComponent(reference)}`,
    { headers: { Authorization: `Bearer ${STRIPE_KEY}` } },
  );
  const body = await res.json();
  const session = body?.data?.[0];
  return session?.payment_status === 'paid' ? session.id : null;
}

// ── Entry ──────────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const payload = await req.json().catch(() => ({}));
    const provider = await activeProvider();

    // A provider webhook: no action field, but an event shape we recognise.
    if (!payload.action) {
      const reference =
        payload?.data?.reference                                  // Paystack
        ?? payload?.data?.object?.client_reference_id             // Stripe
        ?? payload?.data?.object?.metadata?.reference;

      const succeeded =
        payload?.event === 'charge.success'
        || payload?.type === 'checkout.session.completed'
        || payload?.type === 'payment_intent.succeeded';

      if (reference && succeeded) {
        // Never trust the event body for the amount: ask the provider directly.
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

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
