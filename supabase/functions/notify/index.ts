/**
 * Transactional email — the receipt a buyer expects, and the alert a dealer
 * needs, for something that just took someone's money or their weekend.
 *
 * Without this, placing an order, paying, or being refunded produced nothing
 * but an in-app toast — real gap for anything actually moving payments.
 *
 * Deploy:  supabase functions deploy notify --no-verify-jwt
 * Secret:  supabase secrets set RESEND_API_KEY=re_…
 *      and, optionally: NOTIFY_FROM_EMAIL="Forecourt <orders@yourdomain.com>"
 *
 * Uses Resend's HTTP API rather than raw SMTP — the same provider the README
 * already recommends for Supabase's own auth emails, so if that is set up
 * there is nothing new to sign up for, only a second key to add. Until
 * RESEND_API_KEY is set this quietly does nothing rather than erroring —
 * sending a receipt is real, useful polish, not something that should be able
 * to break a checkout if it is not configured yet.
 *
 * Called by the client right after the thing it describes actually happened
 * (an order written, a payment settled, a refund issued) — fire-and-forget,
 * best effort. It re-reads the order/booking/dealership itself with the
 * service key rather than trusting whatever the client says about them, the
 * same caution as the payments function.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM = Deno.env.get('NOTIFY_FROM_EMAIL') ?? 'Forecourt <onboarding@resend.dev>';
const SITE = Deno.env.get('SITE_URL') ?? '';
// Guards the nightly sweep. The database's cron job is the only caller, and
// it holds this in the URL it was given. Unset means the sweep is refused
// outright rather than left open to anyone who finds the address.
const SWEEP_SECRET = Deno.env.get('NOTIFY_SWEEP_SECRET') ?? '';

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

/** What the platform calls itself, and what it bills in. Read once per call. */
async function platform() {
  const { data } = await db.from('platform_settings')
    .select('brand_name, plan_currency, plan_prices, yearly_months').eq('id', 1).maybeSingle();
  return {
    brand: data?.brand_name || 'Forecourt',
    currency: (data?.plan_currency || 'USD').toUpperCase(),
    prices: (data?.plan_prices ?? {}) as Record<string, number>,
    yearlyMonths: Number(data?.yearly_months) || 11,
  };
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const money = (n: number, currency: string) => {
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(n); }
  catch { return `${currency} ${Number(n).toFixed(2)}`; }
};

async function send(to: string, subject: string, html: string) {
  if (!RESEND_KEY || !to) return; // not configured, or nobody to send to — quietly skip
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [to], subject, html }),
    });
  } catch {
    // A missed receipt is not worth failing the checkout over.
  }
}

/** Plain, readable, no template graphics to break in a dark-mode inbox. */
const layout = (title: string, lines: string[], cta?: { label: string; href: string }) => `
  <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;color:#15171c">
    <h2 style="font-size:18px;margin:0 0 14px">${title}</h2>
    ${lines.map((l) => `<p style="font-size:14px;line-height:1.6;color:#3d4350;margin:0 0 12px">${l}</p>`).join('')}
    ${cta ? `<p style="margin:20px 0 0"><a href="${cta.href}" style="display:inline-block;padding:10px 18px;background:#2451d6;color:#fff;border-radius:8px;text-decoration:none;font-size:14px;font-weight:600">${cta.label}</a></p>` : ''}
    <p style="font-size:12px;color:#9aa0aa;margin-top:28px">Sent by Forecourt on behalf of the dealership you dealt with.</p>
  </div>`;

async function loadSubject(kind: string, id: string) {
  const table = kind === 'order' ? 'orders' : 'bookings';
  const { data: row } = await db.from(table).select('*').eq('id', id).maybeSingle();
  if (!row) return null;
  const { data: dealership } = await db.from('dealerships').select('*').eq('id', row.dealership_id).maybeSingle();
  return { row, dealership };
}

const ref = (id: string) => id.toUpperCase().slice(-8);
const accountUrl = SITE ? `${SITE}/account` : '';
const dashboardUrl = (kind: string) => (SITE ? `${SITE}/dashboard/${kind === 'booking' ? 'rentals' : 'orders'}` : '');

async function notifyPlaced(kind: string, row: any, dealership: any) {
  const rent = kind === 'booking';
  const noun = rent ? 'hire request' : 'enquiry';

  await send(
    row.customer_email,
    `${dealership.name}: we have your ${noun} for the ${row.vehicle_name}`,
    layout(`${dealership.name} has your ${noun}`, [
      `Hi ${row.customer_name || 'there'}, this confirms your ${noun} for the <strong>${row.vehicle_name}</strong>${rent ? ` from ${row.starts_on} to ${row.ends_on}` : ''}.`,
      `Reference <strong>${ref(row.id)}</strong>. ${dealership.name} will be in touch at the number or email you gave them.`,
    ], accountUrl ? { label: 'View in your account', href: accountUrl } : undefined),
  );

  if (dealership.email) {
    await send(
      dealership.email,
      `New ${rent ? 'booking request' : 'enquiry'} — ${row.vehicle_name}`,
      layout(`New ${rent ? 'booking request' : 'enquiry'}`, [
        `<strong>${row.customer_name}</strong> just asked about the <strong>${row.vehicle_name}</strong>${rent ? ` for ${row.starts_on} to ${row.ends_on}` : ''}. Reference ${ref(row.id)}.`,
        `Contact: ${row.customer_email}${row.customer_phone ? ` · ${row.customer_phone}` : ''}.`,
        ...(row.note ? [`They added: "${row.note}"`] : []),
      ], SITE ? { label: 'Open your dashboard', href: dashboardUrl(kind) } : undefined),
    );
  }
}

async function notifyPaid(kind: string, row: any, dealership: any) {
  const rent = kind === 'booking';
  const paidFull = row.payment_status === 'paid';

  await send(
    row.customer_email,
    `Payment received — ${row.vehicle_name}`,
    layout('Payment received', [
      `We have received ${money(Number(row.amount_paid), row.currency)} from you for the <strong>${row.vehicle_name}</strong>, reference ${ref(row.id)}, paid to ${dealership.name}.`,
      paidFull ? 'This settles it in full.' : `The remaining balance is arranged directly with ${dealership.name}.`,
    ], accountUrl ? { label: 'View in your account', href: accountUrl } : undefined),
  );

  if (dealership.email) {
    await send(
      dealership.email,
      `Payment received — ${row.vehicle_name}`,
      layout('Payment received', [
        `${row.customer_name} paid ${money(Number(row.amount_paid), row.currency)} for the ${row.vehicle_name}, reference ${ref(row.id)}.`,
      ], SITE ? { label: 'Open your dashboard', href: dashboardUrl(kind) } : undefined),
    );
  }
}

async function notifyRefunded(kind: string, row: any, dealership: any, amount: number) {
  await send(
    row.customer_email,
    `Refund issued — ${row.vehicle_name}`,
    layout('Refund issued', [
      `${dealership.name} has refunded ${money(amount, row.currency)} for the <strong>${row.vehicle_name}</strong>, reference ${ref(row.id)}.`,
      'It should appear back on your card within a few business days, depending on your bank.',
    ], accountUrl ? { label: 'View in your account', href: accountUrl } : undefined),
  );
}

// ── The dealership's own emails ────────────────────────────────────────────
// Everything above is about one customer's order. These are about the
// dealership's own account with the platform: what they signed up to, what
// they paid, and how long they have left.

const billingUrl = SITE ? `${SITE}/dashboard/billing` : '';
const day = (iso: string | null) => (iso
  ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  : 'a date we do not have');

/** Sent once, ever, per dealership per kind per key. False if it already went. */
async function once(dealershipId: string, kind: string, key = '') {
  const { error } = await db.from('sent_emails').insert({ dealership_id: dealershipId, kind, key });
  // A duplicate key is the whole point: it means this one is already covered,
  // so there is nothing to send and nothing to report.
  return !error;
}

async function welcome(d: any) {
  const p = await platform();
  const storefront = SITE ? `${SITE}/d/${d.slug}` : `/d/${d.slug}`;
  const price = Number(p.prices[d.plan] || 0);

  await send(
    d.email,
    `Welcome to ${p.brand}, ${d.name}`,
    layout('Your storefront is live', [
      `Hello — ${d.name} is set up, and <a href="${storefront}">${storefront}</a> is already working. Send that link to a customer and they can browse your cars, ask about one, and pay a deposit without ringing anybody.`,
      `<strong>What ${p.brand} does:</strong> it gives you your own site, with your name and your colours on it, and keeps your stock, your enquiries and your bookings in one dashboard. Customers get an account that works across every dealership here, so a returning buyer never fills the same form twice.`,
      '<strong>Worth doing first:</strong> add a few cars with real photos, set your opening hours and phone number, and choose how you want to be paid — into your bank, or through your own Paystack, Flutterwave or Stripe. Until you choose, anything taken online is collected for you and paid across by hand.',
      price > 0
        ? `You are on the <strong>${d.plan}</strong> plan at ${money(price, p.currency)} a month, and the first month is on us. It renews on <strong>${day(d.plan_renews_at)}</strong> and we will remind you a week before. Paying for a year costs ${p.yearlyMonths} months rather than 12.`
        : 'You are on the <strong>Free</strong> plan, which does not expire. Upgrade whenever you outgrow it.',
    ], SITE ? { label: 'Open your dashboard', href: `${SITE}/dashboard/overview` } : undefined),
  );
}

async function planPaid(d: any, payment: any) {
  const p = await platform();
  const yearly = payment?.detail?.term === 'year';
  await send(
    d.email,
    `Payment received — ${d.plan} plan`,
    layout('Thanks — that is paid', [
      `We have received ${money(Number(payment.amount), payment.currency)} for ${d.name}'s <strong>${d.plan}</strong> plan${yearly ? ', for the year' : ''}.`,
      `Reference <strong>${payment.reference}</strong>. The next payment is due <strong>${day(d.plan_renews_at)}</strong>.`,
      yearly ? '' : `Paying a year at a time costs ${p.yearlyMonths} months instead of 12, if that suits you better.`,
    ].filter(Boolean), billingUrl ? { label: 'See your billing', href: billingUrl } : undefined),
  );
}

async function planDue(d: any) {
  const p = await platform();
  const price = Number(p.prices[d.plan] || 0);
  await send(
    d.email,
    `${d.name}: your ${d.plan} plan renews on ${day(d.plan_renews_at)}`,
    layout('A week to go', [
      `Your <strong>${d.plan}</strong> plan renews on <strong>${day(d.plan_renews_at)}</strong>${price > 0 ? `, at ${money(price, p.currency)}` : ''}.`,
      'Nothing to do if you are carrying on — this is only so the date is not a surprise. You can pay early, and the days you have left are added on rather than lost.',
      `Paying for a year costs ${p.yearlyMonths} months instead of 12.`,
    ], billingUrl ? { label: 'Renew now', href: billingUrl } : undefined),
  );
}

async function planExpired(d: any) {
  await send(
    d.email,
    `${d.name}: your plan ran out today`,
    layout('Your plan has run out', [
      `The <strong>${d.plan}</strong> plan for ${d.name} ran out on <strong>${day(d.plan_renews_at)}</strong>.`,
      '<strong>You have one day.</strong> If it is not renewed by tomorrow your storefront stops showing to customers — they will see a short notice instead of your cars, and nobody can place an order or a booking.',
      'Nothing is deleted. Your cars, your orders and your settings all stay exactly as they are, and renewing puts the storefront back straight away.',
    ], billingUrl ? { label: 'Renew now', href: billingUrl } : undefined),
  );
}

async function planOffline(d: any) {
  const storefront = SITE ? `${SITE}/d/${d.slug}` : `/d/${d.slug}`;
  await send(
    d.email,
    `${d.name}: your storefront is offline`,
    layout('Your storefront is offline', [
      `<a href="${storefront}">${storefront}</a> is no longer showing your cars. Customers see a short notice instead, and no new orders or bookings can be placed.`,
      'Everything is still here. Your dashboard works as normal, your inventory and your orders are untouched, and the moment the plan is renewed the storefront is back.',
      'Nothing is ever deleted because of this.',
    ], billingUrl ? { label: 'Put it back online', href: billingUrl } : undefined),
  );
}

async function planCancelled(d: any) {
  await send(
    d.email,
    `${d.name}: your subscription is cancelled`,
    layout('Cancelled — and kept', [
      `Your <strong>${d.plan}</strong> plan is cancelled, so ${d.name}'s storefront is no longer public. Customers see a short notice rather than your cars.`,
      'Your dashboard, your cars, your photos and every order you have taken are all still here, exactly as they were. Subscribing again brings the storefront straight back.',
      'One thing worth knowing: cancelling is limited to once a month, so if you come back, the next one has to wait 30 days.',
    ], billingUrl ? { label: 'Subscribe again', href: billingUrl } : undefined),
  );
}

const PLAN_MAIL: Record<string, (d: any) => Promise<void>> = {
  plan_due: planDue, plan_expired: planExpired, plan_offline: planOffline,
};

/**
 * The nightly sweep. Asks the database who has crossed into a stage nobody
 * has emailed them about, sends that one email, and writes down that it went.
 * Written down *first*: sending twice is worse than not sending at all, and
 * the insert failing is what makes "once" true even if two sweeps overlap.
 */
async function sweep() {
  const { data, error } = await db.rpc('plan_emails_due');
  if (error) throw new Error(error.message);

  let sent = 0;
  for (const row of data ?? []) {
    if (!(await once(row.dealership_id, row.kind, row.key))) continue;
    const { data: d } = await db.from('dealerships').select('*').eq('id', row.dealership_id).maybeSingle();
    if (!d?.email) continue;
    await PLAN_MAIL[row.kind]?.(d);
    sent += 1;
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    // The nightly sweep, poked by pg_cron. It carries a secret in the query
    // string because the function is deployed without JWT verification, so
    // the address alone is not a credential. No secret set means no sweep.
    const sweepKey = new URL(req.url).searchParams.get('sweep');
    if (sweepKey !== null) {
      if (!SWEEP_SECRET || sweepKey !== SWEEP_SECRET) return json({ error: 'Not for you' }, 403);
      return json({ sent: await sweep() });
    }

    const payload = await req.json().catch(() => ({}));
    const { type, kind, subjectId } = payload;
    if (!type) return json({ error: 'type is required' }, 400);

    // ── A dealership's own account ──────────────────────────────────────
    // These carry a dealership id rather than an order, and the dealership
    // is re-read here rather than trusted from the request, same as the rest.
    if (['welcome', 'plan_paid', 'plan_cancelled'].includes(type)) {
      const dealershipId = String(payload.dealershipId || '');
      if (!dealershipId) return json({ error: 'dealershipId is required' }, 400);
      const { data: d } = await db.from('dealerships').select('*').eq('id', dealershipId).maybeSingle();
      if (!d) return json({ error: 'Dealership not found' }, 404);
      if (!d.email) return json({ sent: false, why: 'no address on file' });

      if (type === 'welcome') {
        // Once per dealership, ever — a second signup attempt, or a retry
        // from a flaky connection, must not greet them twice.
        if (!(await once(d.id, 'welcome'))) return json({ sent: false, why: 'already welcomed' });
        await welcome(d);
      } else if (type === 'plan_cancelled') {
        // Only if they really have cancelled. This function is deployed
        // without JWT verification and dealership ids are readable by anyone
        // browsing a storefront, so without this check a stranger could post
        // one id after another and send every dealership on the platform a
        // "your subscription is cancelled" email from our own domain.
        if (d.plan_status !== 'cancelled') return json({ sent: false, why: 'not cancelled' });
        await planCancelled(d);
      } else {
        const { data: payment } = await db.from('payments')
          .select('*').eq('reference', String(payload.reference || '')).maybeSingle();
        if (!payment || payment.dealership_id !== d.id || payment.kind !== 'plan') {
          return json({ error: 'That is not a plan payment for this dealership' }, 400);
        }
        // Paying clears whatever reminders were sent about the old date, so
        // the next cycle gets its own.
        await db.from('sent_emails').delete().eq('dealership_id', d.id)
          .in('kind', ['plan_due', 'plan_expired', 'plan_offline']);
        await planPaid(d, payment);
      }
      return json({ sent: true });
    }

    // ── One customer's order or booking ─────────────────────────────────
    if (!kind || !subjectId) return json({ error: 'kind and subjectId are required' }, 400);
    if (!['order', 'booking'].includes(kind)) return json({ error: `Unknown kind: ${kind}` }, 400);

    const loaded = await loadSubject(kind, subjectId);
    if (!loaded) return json({ error: 'Not found' }, 404);
    const { row, dealership } = loaded;
    if (!dealership) return json({ error: 'Dealership not found' }, 404);

    // The amount just refunded is already zeroed off the row by the time this
    // fires (refund_payment() resets amount_paid), so the client passes what
    // it paid before that happened — everything else here is re-read fresh
    // from the database, never trusted from the request.
    const refundedAmount = Number(payload.amount ?? row.amount_paid ?? 0);

    if (type === 'placed') await notifyPlaced(kind, row, dealership);
    else if (type === 'paid') await notifyPaid(kind, row, dealership);
    else if (type === 'refunded') await notifyRefunded(kind, row, dealership, refundedAmount);
    else return json({ error: `Unknown type: ${type}` }, 400);

    return json({ sent: true });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
