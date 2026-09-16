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

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const payload = await req.json().catch(() => ({}));
    const { type, kind, subjectId } = payload;
    if (!type || !kind || !subjectId) return json({ error: 'type, kind and subjectId are required' }, 400);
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
