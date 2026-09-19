/**
 * How a dealership gets paid — the parts the dashboard needs to say it
 * plainly and catch a wrong paste before it ever leaves the browser. The
 * payments function checks all of it again, with the provider itself.
 *
 *   bank     — Forecourt's Paystack pays straight into the dealer's bank
 *   paystack — the dealer's own Paystack account, through their keys
 *   stripe   — the dealer's own Stripe account, through their keys
 */

/**
 * Paying into a bank goes through Forecourt's own Paystack, which settles in
 * one country's currency — naira. Everywhere else, a dealer's own Paystack
 * or Stripe account is the way.
 */
export const BANK_PAYOUT_CURRENCIES = ['NGN'];
export const canPayIntoBank = (currency) => BANK_PAYOUT_CURRENCIES.includes(String(currency || '').toUpperCase());

/** What's wrong with a pasted key, in words a dealer can act on — or null. */
export function keyProblem(provider, secretKey, webhookSecret) {
  const key = String(secretKey || '').trim();
  if (!key) return 'Paste your secret key.';
  if (/^pk_/.test(key)) return "That's your public key — paste the secret key, the one starting sk_.";
  if (!/^(sk|rk)_(live|test)_[A-Za-z0-9]+$/.test(key)) return 'A secret key starts with sk_live_ or sk_test_ — copy it again from your dashboard.';
  if (provider === 'stripe') {
    const whsec = String(webhookSecret || '').trim();
    if (!whsec) return 'Stripe also needs the webhook signing secret — it starts with whsec_.';
    if (!/^whsec_[A-Za-z0-9]+$/.test(whsec)) return 'The webhook signing secret starts with whsec_.';
  }
  return null;
}

/** "Access Bank ····1234 · ADENEKAN OKIKI", or "Your own Paystack · key ····a1b2". */
export function payoutSummary(payout) {
  if (!payout) return null;
  if (payout.method === 'bank') {
    return [payout.bankName, payout.accountLast4 && `····${payout.accountLast4}`, payout.accountName].filter(Boolean).join(' · ');
  }
  const name = payout.method === 'stripe' ? 'Stripe' : 'Paystack';
  return `Your own ${name} · key ····${payout.keyHint || '????'}${payout.live === false ? ' · test mode' : ''}`;
}

/** Where a dealer's own Paystack or Stripe account sends word of each payment. */
export const dealerWebhookUrl = (supabaseUrl, dealershipId) =>
  `${String(supabaseUrl || '').replace(/\/+$/, '')}/functions/v1/payments?dealer=${dealershipId}`;
