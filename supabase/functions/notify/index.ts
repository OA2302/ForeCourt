/**
 * Transactional email — the receipt a buyer expects, and the alert a dealer
 * needs, for something that just took someone's money or their weekend.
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
 * Everything here re-reads what it describes with the service key rather than
 * trusting the request, and anything a stranger could trigger is sent at most
 * once per real event: a receipt once per settled payment, an alert once per
 * change. So the worst a forged request can do is send an email that was true
 * and due anyway.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM = Deno.env.get('NOTIFY_FROM_EMAIL') ?? 'Forecourt <onboarding@resend.dev>';
const SITE = Deno.env.get('SITE_URL') ?? '';
// Guards the daily sweep. The database's cron job is the only caller, and
// it holds this in the URL it was given. Unset means the sweep is refused
// outright rather than left open to anyone who finds the address.
const SWEEP_SECRET = Deno.env.get('NOTIFY_SWEEP_SECRET') ?? '';

/** Compared in fixed time, so the secret cannot be guessed a character at a time. */
function sameSecret(sent: string | null, expected: string) {
  if (!sent || !expected || sent.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < sent.length; i += 1) diff |= sent.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
// Mirrors src/lib/subscription.js and plan_lapsed() / plan_renewals_due().
const GRACE_DAYS = 2;
const RETRY_DAYS = 14;
const RENEW_WINDOW_DAYS = 4; // paying for the plan already running opens this long before it ends

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

/** What the platform calls itself, and what it bills in. Read once per call. */
async function platform() {
  // Every column, so a database without the storefront-domain ones yet still works.
  const { data } = await db.from('platform_settings').select('*').eq('id', 1).maybeSingle();
  return {
    brand: data?.brand_name || 'Forecourt',
    domain: String(data?.store_domain || ''),
    subdomains: Boolean(data?.store_domain && data?.store_subdomains),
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

/** Anything a dealer or buyer typed goes through this before it is put in an email. */
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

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
const layout = (title: string, lines: string[], cta?: { label: string; href: string }, footer = 'Sent on behalf of the dealership you dealt with.') => `
  <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;color:#15171c">
    <h2 style="font-size:18px;margin:0 0 14px">${title}</h2>
    ${lines.map((l) => `<p style="font-size:14px;line-height:1.6;color:#3d4350;margin:0 0 12px">${l}</p>`).join('')}
    ${cta ? `<p style="margin:20px 0 0"><a href="${cta.href}" style="display:inline-block;padding:10px 18px;background:#2451d6;color:#fff;border-radius:8px;text-decoration:none;font-size:14px;font-weight:600">${cta.label}</a></p>` : ''}
    <p style="font-size:12px;color:#9aa0aa;margin-top:28px">${footer}</p>
  </div>`;

const toDealer = async () => `Sent by ${esc((await platform()).brand)} about your dealership's account.`;

async function loadSubject(kind: string, id: string) {
  const table = kind === 'order' ? 'orders' : 'bookings';
  const { data: row } = await db.from(table).select('*').eq('id', id).maybeSingle();
  if (!row) return null;
  const { data: dealership } = await db.from('dealerships').select('*').eq('id', row.dealership_id).maybeSingle();
  return { row, dealership };
}

const ref = (id: string) => id.toUpperCase().slice(-8);

/**
 * A storefront's address, the way the platform hands them out now:
 * <slug>.<domain> once the console has switched storefronts to subdomains,
 * /d/<slug> on SITE_URL until then. Mirrors storeUrl() in src/lib/site.js.
 */
async function storefrontUrl(slug: string) {
  const p = await platform();
  if (p.subdomains && p.domain) return `https://${slug}.${p.domain}`;
  return SITE ? `${SITE}/d/${slug}` : `/d/${slug}`;
}

// A customer signed in on a storefront's own subdomain is signed in there,
// not on the platform's domain, so "your account" is that storefront's.
const accountUrl = SITE ? `${SITE}/account/orders` : '';
async function accountFor(dealership: any) {
  const p = await platform();
  if (p.subdomains && p.domain && dealership?.slug) return `https://${dealership.slug}.${p.domain}/account/orders`;
  return accountUrl;
}
const dashboardUrl = (kind: string) => (SITE ? `${SITE}/dashboard/${kind === 'booking' ? 'rentals' : 'orders'}` : '');

/** Sent once, ever, per dealership per kind per key. False if it already went. */
async function once(dealershipId: string, kind: string, key = '') {
  const { error } = await db.from('sent_emails').insert({ dealership_id: dealershipId, kind, key });
  // A duplicate key is the whole point: it means this one is already covered,
  // so there is nothing to send and nothing to report.
  return !error;
}

// ── One customer's order or booking ───────────────────────────────────────

async function notifyPlaced(kind: string, row: any, dealership: any) {
  const rent = kind === 'booking';
  const noun = rent ? 'hire request' : 'enquiry';
  const account = await accountFor(dealership);

  await send(
    row.customer_email,
    `${dealership.name}: we have your ${noun} for the ${row.vehicle_name}`,
    layout(`${esc(dealership.name)} has your ${noun}`, [
      `Hi ${esc(row.customer_name || 'there')}, this confirms your ${noun} for the <strong>${esc(row.vehicle_name)}</strong>${rent ? ` from ${row.starts_on} to ${row.ends_on}` : ''}.`,
      `Reference <strong>${ref(row.id)}</strong>. ${esc(dealership.name)} will be in touch at the number or email you gave them.`,
    ], account ? { label: 'View in your account', href: account } : undefined),
  );

  if (dealership.email) {
    await send(
      dealership.email,
      `New ${rent ? 'booking request' : 'enquiry'}: ${row.vehicle_name}`,
      layout(`New ${rent ? 'booking request' : 'enquiry'}`, [
        `<strong>${esc(row.customer_name)}</strong> just asked about the <strong>${esc(row.vehicle_name)}</strong>${rent ? ` for ${row.starts_on} to ${row.ends_on}` : ''}. Reference ${ref(row.id)}.`,
        `Contact: ${esc(row.customer_email)}${row.customer_phone ? ` · ${esc(row.customer_phone)}` : ''}.`,
        ...(row.note ? [`They added: "${esc(row.note)}"`] : []),
      ], SITE ? { label: 'Open your dashboard', href: dashboardUrl(kind) } : undefined),
    );
  }
}

/** One payment on an order or a hire: what arrived, how, and what is left. */
async function orderReceipt(payment: any) {
  const loaded = await loadSubject(payment.kind, payment.subject_id);
  if (!loaded?.dealership) return;
  const { row, dealership } = loaded;
  const account = await accountFor(dealership);
  const owed = payment.kind === 'booking' ? Number(row.total) : Number(row.amount);
  const paidSoFar = Number(row.amount_paid || 0);
  const left = Math.max(0, owed - paidSoFar);
  const how = payment.provider === 'transfer'
    ? `by bank transfer, recorded by ${esc(dealership.name)} once it reached their account`
    : payment.detail?.method === 'transfer' ? 'by bank transfer' : 'by card';

  await send(
    row.customer_email,
    `Payment received: ${row.vehicle_name}`,
    layout('Payment received', [
      `${esc(dealership.name)} has received <strong>${money(Number(payment.amount), payment.currency)}</strong> from you for the <strong>${esc(row.vehicle_name)}</strong>, ${how}.`,
      left > 0.5
        ? `That brings what you have paid to ${money(paidSoFar, payment.currency)}. The remaining ${money(left, payment.currency)} is arranged with ${esc(dealership.name)}.`
        : 'That settles it in full.',
      `Order reference ${ref(row.id)}, payment reference ${esc(payment.reference)}.`,
    ], account ? { label: 'View in your account', href: account } : undefined),
  );

  // A transfer the dealer recorded themselves needs no alert back to them.
  if (dealership.email && payment.provider !== 'transfer') {
    await send(
      dealership.email,
      `Payment received: ${row.vehicle_name}`,
      layout('Payment received', [
        `${esc(row.customer_name)} paid ${money(Number(payment.amount), payment.currency)} for the ${esc(row.vehicle_name)}, ${how}. Reference ${ref(row.id)}.`,
        left > 0.5 ? `${money(left, payment.currency)} is still to settle.` : 'That settles it in full.',
      ], SITE ? { label: 'Open your dashboard', href: dashboardUrl(payment.kind) } : undefined),
    );
  }
}

async function notifyRefunded(kind: string, row: any, dealership: any, amount: number) {
  const account = await accountFor(dealership);
  await send(
    row.customer_email,
    `Refund issued: ${row.vehicle_name}`,
    layout('Refund issued', [
      `${esc(dealership.name)} has refunded ${money(amount, row.currency)} for the <strong>${esc(row.vehicle_name)}</strong>, reference ${ref(row.id)}.`,
      'It should appear back on your card within a few business days, depending on your bank.',
    ], account ? { label: 'View in your account', href: account } : undefined),
  );
}

/** The buyer says they have sent a transfer. The dealer checks their bank before recording it. */
async function notifyTransferSent(kind: string, row: any, dealership: any) {
  if (!dealership.email) return;
  await send(
    dealership.email,
    `${row.customer_name} says they have sent a bank transfer`,
    layout('Check your account for a transfer', [
      `<strong>${esc(row.customer_name)}</strong> says they have sent a bank transfer for the <strong>${esc(row.vehicle_name)}</strong>. The narration should say <strong>${ref(row.id)}</strong>.`,
      '<strong>Look in your bank account before you record it.</strong> Only money you can see in your account has arrived. A screenshot, a forwarded SMS alert or a "transfer successful" page is not proof: all three are easy to fake.',
      `Once it is there, open the order and choose Record a bank transfer. ${esc(row.customer_name)} is told the moment you do.`,
    ], SITE ? { label: 'Open the order', href: dashboardUrl(kind) } : undefined),
  );
}

// ── The dealership's own account ──────────────────────────────────────────

const billingUrl = SITE ? `${SITE}/dashboard/billing` : '';
const day = (iso: string | null) => (iso
  ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  : 'a date we do not have');
const plus = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString();
const planName = (id: string) => (id ? id.charAt(0).toUpperCase() + id.slice(1) : 'your');

/** The card a plan renews on, if it has one, and how to name it in a sentence. */
async function cardOf(dealershipId: string) {
  const { data } = await db.from('plan_cards').select('*').eq('dealership_id', dealershipId).maybeSingle();
  return data ? { ...data, label: `${esc(data.brand || 'Card')} ending ${esc(data.last4)}` } : null;
}

/** What the bank said the last time this renewal date was tried. */
async function lastTry(dealershipId: string, periodEnds: string) {
  const { data } = await db.from('plan_renewals').select('outcome, message, attempted_at')
    .eq('dealership_id', dealershipId).eq('period_ends', periodEnds)
    .order('attempted_at', { ascending: false }).limit(1).maybeSingle();
  return data;
}

async function welcome(d: any) {
  const p = await platform();
  const storefront = await storefrontUrl(d.slug);
  const price = Number(p.prices[d.plan] || 0);
  // A paid plan picked at sign-up is closed to customers until it is paid for.
  const unpaid = price > 0 && d.plan_status === 'unpaid';

  await send(
    d.email,
    `Welcome to ${p.brand}, ${d.name}`,
    layout(unpaid ? 'Your dealership is set up' : 'Your storefront is live', [
      unpaid
        ? `Hello. ${esc(d.name)} is set up at <a href="${storefront}">${storefront}</a>. It opens to customers as soon as your plan is paid for. Until then they see a short page saying you are not open yet.`
        : `Hello. ${esc(d.name)} is set up, and <a href="${storefront}">${storefront}</a> is already working. Send that link to a customer and they can browse your cars and ask about one without ringing anybody.`,
      `<strong>What ${esc(p.brand)} does:</strong> it gives you your own site, with your name and your colours on it, and keeps your stock, your enquiries and your bookings in one dashboard. Customers get an account that works across every dealership here, so a returning buyer never fills the same form twice.`,
      '<strong>Worth doing first:</strong> add a few cars with real photos, set your opening hours and phone number, and choose how you want to be paid in Getting paid.',
      unpaid
        ? `You picked the <strong>${planName(d.plan)}</strong> plan, at ${money(price, p.currency)} a month. Pay for it in Plan & billing and your storefront opens straight away. Tick "Renew automatically" and it renews itself on that card each month, with an email a week before each charge. Or move to Free, which costs nothing and never expires.`
        : price > 0
          ? `You are on the <strong>${planName(d.plan)}</strong> plan at ${money(price, p.currency)} a month.`
          : 'You are on the <strong>Free</strong> plan, which does not expire. Upgrade whenever you outgrow it.',
    ], SITE ? { label: 'Open your dashboard', href: `${SITE}/dashboard/overview` } : undefined, await toDealer()),
  );
}

/** A plan payment: by hand, or taken automatically on the renewal date. */
async function planReceipt(payment: any) {
  const { data: d } = await db.from('dealerships').select('*').eq('id', payment.dealership_id).maybeSingle();
  if (!d?.email) return;
  const p = await platform();
  const yearly = payment?.detail?.term === 'year';
  const auto = payment?.detail?.auto === true;
  const card = await cardOf(d.id);
  // Paying clears the reminders about the old date, so the next cycle gets its own.
  await db.from('sent_emails').delete().eq('dealership_id', d.id)
    .in('kind', ['plan_due', 'plan_expired', 'plan_offline', 'plan_renew_failed', 'plan_renew_stopped']);

  await send(
    d.email,
    auto ? `Renewed: your ${planName(d.plan)} plan` : `Payment received: ${planName(d.plan)} plan`,
    layout(auto ? 'Thanks for staying with us' : 'Thanks, that is paid', [
      auto
        ? `Your <strong>${planName(d.plan)}</strong> plan for ${esc(d.name)} has renewed. We took ${money(Number(payment.amount), payment.currency)} from ${card ? card.label : 'your card'}.`
        : `We have received ${money(Number(payment.amount), payment.currency)} for ${esc(d.name)}'s <strong>${planName(d.plan)}</strong> plan${yearly ? ', for the year' : ''}.`,
      `Reference <strong>${esc(payment.reference)}</strong>. It runs until <strong>${day(d.plan_renews_at)}</strong>.`,
      card
        ? `On that date we will charge ${card.label} again, and email you a week before. You can change the card or stop that in Plan & billing.`
        : 'It will not renew by itself: pay again in Plan & billing before then, and tick "renew automatically" if you would rather not have to.',
      yearly ? '' : `Paying a year at a time costs ${p.yearlyMonths} months instead of 12, if that suits you better.`,
    ].filter(Boolean), billingUrl ? { label: 'See your billing', href: billingUrl } : undefined, await toDealer()),
  );
}

async function planDue(d: any) {
  const p = await platform();
  const price = Number(p.prices[d.plan] || 0);
  const card = await cardOf(d.id);
  const opens = day(plus(d.plan_renews_at, -RENEW_WINDOW_DAYS));
  await send(
    d.email,
    card ? `${d.name}: your ${planName(d.plan)} plan renews on ${day(d.plan_renews_at)}` : `${d.name}: your ${planName(d.plan)} plan runs out on ${day(d.plan_renews_at)}`,
    layout('A week to go', card ? [
      `Your <strong>${planName(d.plan)}</strong> plan renews on <strong>${day(d.plan_renews_at)}</strong>. We will charge ${card.label}${price > 0 ? ` ${money(price, p.currency)}` : ''} that morning.`,
      `Nothing to do if that card is still good. To use a different one, pay with it in Plan & billing from ${opens} and tick "Renew automatically"; to stop renewing, remove the card there.`,
    ] : [
      `Your <strong>${planName(d.plan)}</strong> plan runs out on <strong>${day(d.plan_renews_at)}</strong>${price > 0 ? `. Renewing costs ${money(price, p.currency)}` : ''}.`,
      `It will not renew by itself, because there is no card on it. You can pay in Plan & billing from <strong>${opens}</strong>, four days before it runs out, and the new month starts when this one ends, so nothing is lost by paying then.`,
      `Paying for a year costs ${p.yearlyMonths} months instead of 12.`,
    ], billingUrl ? { label: 'See your billing', href: billingUrl } : undefined, await toDealer()),
  );
}

async function planExpired(d: any) {
  await send(
    d.email,
    `${d.name}: your plan ran out today`,
    layout('Your plan has run out', [
      `The <strong>${planName(d.plan)}</strong> plan for ${esc(d.name)} ran out on <strong>${day(d.plan_renews_at)}</strong>.`,
      `<strong>You have ${GRACE_DAYS} days.</strong> If it is not renewed by ${day(plus(d.plan_renews_at, GRACE_DAYS))}, your storefront is paused: customers see a short notice instead of your cars, and nobody can place an order or a booking.`,
      'Nothing is deleted. Your cars, your orders and your settings all stay exactly as they are, and renewing puts the storefront back straight away.',
    ], billingUrl ? { label: 'Renew now', href: billingUrl } : undefined, await toDealer()),
  );
}

async function planRenewFailed(d: any) {
  const p = await platform();
  const card = await cardOf(d.id);
  const tried = await lastTry(d.id, d.plan_renews_at);
  const said = tried?.outcome === 'needs_you'
    ? 'Your bank wants you to approve this payment yourself, which it will not let us do for you.'
    : tried?.message ? `The bank said: "${esc(String(tried.message).replace(/[.\s]+$/, ''))}".` : 'The bank did not say why.';
  await send(
    d.email,
    `${d.name}: your plan renewal didn't go through`,
    layout('The renewal didn’t go through', [
      `We tried to take ${money(Number(p.prices[d.plan] || 0), p.currency)} from ${card ? card.label : 'your card'} to renew your <strong>${planName(d.plan)}</strong> plan, and it didn't go through. ${said}`,
      'This is usually the bank being careful: a daily limit, a card that has expired or been replaced, or a payment it wanted to check with you first.',
      `<strong>Your storefront stays up until ${day(plus(d.plan_renews_at, GRACE_DAYS))}.</strong> We will try the card again every day. If nothing has gone through by then, the storefront is paused until it does, and we keep trying until ${day(plus(d.plan_renews_at, RETRY_DAYS))}.`,
      'To sort it now, pay in Plan & billing with this card or a different one. It comes back straight away, and that card becomes the one we renew on if you tick "renew automatically".',
    ], billingUrl ? { label: 'Pay now', href: billingUrl } : undefined, await toDealer()),
  );
}

async function planOffline(d: any) {
  const storefront = await storefrontUrl(d.slug);
  const card = await cardOf(d.id);
  await send(
    d.email,
    `${d.name}: your storefront is paused`,
    layout('Your storefront is paused', [
      `<a href="${storefront}">${storefront}</a> is no longer showing your cars. Customers see a short notice instead, and no new orders or bookings can be placed.`,
      card
        ? `We are still trying ${card.label} once a day, until ${day(plus(d.plan_renews_at, RETRY_DAYS))}. The moment a payment goes through, by that card or by one you pay with yourself, the storefront is back.`
        : 'The moment the plan is renewed, the storefront is back.',
      'Everything is still here. Your dashboard works as normal, and your inventory and your orders are untouched. Nothing is ever deleted because of this.',
    ], billingUrl ? { label: 'Put it back online', href: billingUrl } : undefined, await toDealer()),
  );
}

/** Fourteen days of tries: tell the dealer we have stopped, and tell platform staff. */
async function planRenewStopped(d: any) {
  const p = await platform();
  const card = await cardOf(d.id);
  const tried = await lastTry(d.id, d.plan_renews_at);
  await send(
    d.email,
    `${d.name}: we've stopped trying your card`,
    layout('We’ve stopped trying your card', [
      `We tried ${card ? card.label : 'your card'} every day for ${RETRY_DAYS} days to renew your <strong>${planName(d.plan)}</strong> plan, and none of them went through, so we have stopped.`,
      'Your storefront stays paused, and everything behind it is still here. Pay in Plan & billing, with any card, and it is back straight away.',
    ], billingUrl ? { label: 'Renew now', href: billingUrl } : undefined, await toDealer()),
  );

  const { data: staff } = await db.from('memberships').select('user_id').eq('role', 'platform');
  for (const m of staff ?? []) {
    const { data: u } = await db.auth.admin.getUserById(m.user_id);
    if (!u?.user?.email) continue;
    await send(
      u.user.email,
      `${p.brand}: ${d.name}'s renewal failed for ${RETRY_DAYS} days`,
      layout('A renewal has stopped', [
        `<strong>${esc(d.name)}</strong> (/d/${esc(d.slug)}) has been on a failed renewal since ${day(d.plan_renews_at)}. ${card ? `${card.label} was tried` : 'Their card was tried'} once a day for ${RETRY_DAYS} days and declined each time${tried?.message ? `, most recently with "${esc(String(tried.message).replace(/[.\s]+$/, ''))}"` : ''}.`,
        `Their ${planName(d.plan)} storefront is paused and automatic retries have stopped. They have been told. Nothing more happens unless they pay, or you step in from the console.`,
      ], SITE ? { label: 'Open the console', href: `${SITE}/platform` } : undefined, `Sent to ${esc(p.brand)} platform staff.`),
    );
  }
}

async function planCancelled(d: any) {
  await send(
    d.email,
    `${d.name}: your subscription is cancelled`,
    layout('Cancelled, and kept', [
      `Your <strong>${planName(d.plan)}</strong> plan is cancelled, so ${esc(d.name)}'s storefront is no longer public and nothing will be charged. Customers see a short notice rather than your cars.`,
      'Your dashboard, your cars, your photos and every order you have taken are all still here, exactly as they were. Subscribing again brings the storefront straight back, on this plan or a smaller one if your stock fits it.',
      'One thing worth knowing: cancelling is limited to once a month, so if you come back, the next one has to wait 30 days.',
    ], billingUrl ? { label: 'Subscribe again', href: billingUrl } : undefined, await toDealer()),
  );
}

/** A dealership's bank details for transfers changed. How a stolen login steals money, so always said. */
async function transferChanged(d: any, account: any) {
  await send(
    d.email,
    `${d.name}: your bank details for transfers were changed`,
    layout('Your transfer details changed', [
      `The account buyers are shown when they pay ${esc(d.name)} by bank transfer is now <strong>${esc(account.bank_name)}, ending ${esc(String(account.account_number).slice(-4))}</strong>, in the name <strong>${esc(account.account_name)}</strong>.`,
      '<strong>If you did not make this change</strong>, someone else has your login. Change your password now, then put your own details back in Getting paid. Until you do, buyers paying by transfer would be sending money to that account.',
    ], SITE ? { label: 'Check Getting paid', href: `${SITE}/dashboard/payouts` } : undefined, await toDealer()),
  );
}

const PLAN_MAIL: Record<string, (d: any) => Promise<void>> = {
  plan_due: planDue,
  plan_expired: planExpired,
  plan_renew_failed: planRenewFailed,
  plan_offline: planOffline,
  plan_renew_stopped: planRenewStopped,
};

/** One receipt per settled payment, however many times it is asked for. */
async function receipt(reference: string) {
  const { data: payment } = await db.from('payments').select('*').eq('reference', reference).maybeSingle();
  if (!payment || payment.status !== 'paid' || !payment.dealership_id) return false;
  if (!(await once(payment.dealership_id, 'receipt', payment.reference))) return false;
  if (payment.kind === 'plan') await planReceipt(payment);
  else if (payment.subject_id) await orderReceipt(payment);
  return true;
}

/**
 * The daily sweep. Asks the database who has crossed into a stage nobody
 * has emailed them about, sends that one email, and writes down that it went.
 * Written down *first*: sending twice is worse than not sending at all, and
 * the insert failing is what makes "once" true even if two sweeps overlap.
 * Then any receipt that did not go out when its payment settled.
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

  const { data: owed } = await db.rpc('receipts_due');
  for (const r of owed ?? []) if (await receipt(r.reference)) sent += 1;
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    // The sweep, poked by pg_cron and after each renewal run. It carries a
    // secret in the query string because the function is deployed without
    // JWT verification, so the address alone is not a credential.
    const sweepKey = new URL(req.url).searchParams.get('sweep');
    if (sweepKey !== null) {
      if (!SWEEP_SECRET || !sameSecret(sweepKey, SWEEP_SECRET)) return json({ error: 'Not for you' }, 403);
      return json({ sent: await sweep() });
    }

    const payload = await req.json().catch(() => ({}));
    const { type, kind, subjectId } = payload;
    if (!type) return json({ error: 'type is required' }, 400);

    // A receipt for one settled payment. Asked for by the payments function
    // when it settles one, and by the app in test mode.
    if (type === 'receipt') {
      return json({ sent: await receipt(String(payload.reference || '')) });
    }

    // ── A dealership's own account ──────────────────────────────────────
    if (['welcome', 'plan_cancelled', 'transfer_changed'].includes(type)) {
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
        // Only if they really have cancelled, and once per cancellation.
        // Dealership ids are readable by anyone browsing a storefront, so
        // without this a stranger could send every dealership a
        // "your subscription is cancelled" email from our own domain.
        if (d.plan_status !== 'cancelled') return json({ sent: false, why: 'not cancelled' });
        if (!(await once(d.id, 'plan_cancelled', String(d.plan_cancelled_at || '')))) return json({ sent: false, why: 'already sent' });
        await planCancelled(d);
      } else {
        // Only for a change that really happened in the last few minutes,
        // and once per change.
        const { data: a } = await db.from('dealer_transfer_accounts').select('*').eq('dealership_id', d.id).maybeSingle();
        if (!a || Date.now() - Date.parse(a.updated_at) > 10 * 60_000) return json({ sent: false, why: 'no recent change' });
        if (!(await once(d.id, 'transfer_changed', String(a.updated_at)))) return json({ sent: false, why: 'already sent' });
        await transferChanged(d, a);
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

    if (type === 'placed') {
      if (!(await once(dealership.id, 'placed', row.id))) return json({ sent: false, why: 'already sent' });
      await notifyPlaced(kind, row, dealership);
    } else if (type === 'refunded') {
      // The amount just refunded is already zeroed off the row by the time
      // this fires, so the refunded payment itself says what it was.
      const { data: refunded } = await db.from('payments').select('*')
        .eq('kind', kind).eq('subject_id', row.id).eq('status', 'refunded')
        .order('refunded_at', { ascending: false }).limit(1).maybeSingle();
      if (!refunded || !(await once(dealership.id, 'refunded', refunded.reference))) return json({ sent: false, why: 'nothing refunded' });
      await notifyRefunded(kind, row, dealership, Number(refunded.amount));
    } else if (type === 'transfer_sent') {
      // Only a claim the buyer made in the last few minutes, and once each.
      if (!row.transfer_sent_at || Date.now() - Date.parse(row.transfer_sent_at) > 10 * 60_000) return json({ sent: false, why: 'no recent claim' });
      if (!(await once(dealership.id, 'transfer_sent', `${row.id}:${row.transfer_sent_at}`))) return json({ sent: false, why: 'already sent' });
      await notifyTransferSent(kind, row, dealership);
    } else {
      return json({ error: `Unknown type: ${type}` }, 400);
    }

    return json({ sent: true });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
