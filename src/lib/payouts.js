/**
 * How a dealership gets paid — the parts the dashboard needs to say it
 * plainly and catch a wrong paste before it ever leaves the browser. The
 * payments function checks all of it again, with the provider itself.
 *
 *   bank        — Forecourt's Paystack pays straight into the dealer's bank
 *   paystack    — the dealer's own Paystack account, through their keys
 *   stripe      — the dealer's own Stripe account, through their keys
 *   flutterwave — the dealer's own Flutterwave account, through their keys
 */

/** Everything a dealership could be offered. The platform console narrows it. */
export const ALL_PAYMENT_OPTIONS = ['bank', 'paystack', 'stripe', 'flutterwave'];

export const PROVIDER_NAMES = {
  bank: 'Straight into my bank',
  paystack: 'Paystack',
  stripe: 'Stripe',
  flutterwave: 'Flutterwave',
};

/**
 * Paying into a bank goes through Forecourt's own Paystack, which settles in
 * one country's currency — naira. Everywhere else, a dealer's own account is
 * the way.
 */
export const BANK_PAYOUT_CURRENCIES = ['NGN'];
export const canPayIntoBank = (currency) => BANK_PAYOUT_CURRENCIES.includes(String(currency || '').toUpperCase());

/** What's wrong with a pasted key, in words a dealer can act on — or null. */
export function keyProblem(provider, secretKey, webhookSecret) {
  const key = String(secretKey || '').trim();
  const whsec = String(webhookSecret || '').trim();
  if (!key) return 'Paste your secret key.';

  if (provider === 'flutterwave') {
    if (/^FLWPUBK/i.test(key)) return "That's your public key. Paste the secret key, the one starting FLWSECK.";
    if (!/^FLWSECK(_TEST)?-[A-Za-z0-9-]+$/i.test(key)) return 'A Flutterwave secret key starts with FLWSECK-. Copy it again from your dashboard.';
    // Flutterwave signs nothing; the secret hash is the only thing separating
    // a real notification from anyone who can guess the address.
    if (!whsec) return 'Flutterwave also needs the secret hash you set in its dashboard, under Settings → Webhooks.';
    return null;
  }

  if (/^pk_/.test(key)) return "That's your public key. Paste the secret key, the one starting sk_.";
  if (!/^(sk|rk)_(live|test)_[A-Za-z0-9]+$/.test(key)) return 'A secret key starts with sk_live_ or sk_test_. Copy it again from your dashboard.';
  if (provider === 'stripe') {
    if (!whsec) return 'Stripe also needs the webhook signing secret. It starts with whsec_.';
    if (!/^whsec_[A-Za-z0-9]+$/.test(whsec)) return 'The webhook signing secret starts with whsec_.';
  }
  return null;
}

/**
 * What's wrong with an optional Flutterwave public key, or null. With one,
 * cards are taken in Flutterwave's popup over Forecourt instead of on its own
 * page. It has to match the secret key's mode, or the popup would charge a
 * different account from the one that checks the payment.
 */
export function publicKeyProblem(provider, publicKey, secretKey = '') {
  const pub = String(publicKey || '').trim();
  if (!pub || provider !== 'flutterwave') return null;
  if (/^FLWSECK/i.test(pub)) return "That's your secret key. The public key starts with FLWPUBK.";
  if (!/^FLWPUBK(_TEST)?-[A-Za-z0-9-]+$/i.test(pub)) return 'A Flutterwave public key starts with FLWPUBK-. Copy it again from your dashboard.';
  const sec = String(secretKey || '').trim();
  if (sec && /^FLWPUBK_TEST/i.test(pub) !== /^FLWSECK_TEST/i.test(sec)) {
    return 'The public key and the secret key must both be live keys, or both test keys.';
  }
  return null;
}

/** True when this provider needs a second secret for its webhook to be trusted. */
export const needsWebhookSecret = (provider) => provider === 'stripe' || provider === 'flutterwave';

/** "Access Bank ····1234 · ADENEKAN OKIKI", or "Your own Paystack · key ····a1b2". */
export function payoutSummary(payout) {
  if (!payout) return null;
  if (payout.method === 'bank') {
    return [payout.bankName, payout.accountLast4 && `····${payout.accountLast4}`, payout.accountName].filter(Boolean).join(' · ');
  }
  const name = PROVIDER_NAMES[payout.method] || 'provider';
  return `Your own ${name} · key ····${payout.keyHint || '????'}${payout.live === false ? ' · test mode' : ''}`;
}

/** Where a dealer's own account sends word of each payment. */
export const dealerWebhookUrl = (supabaseUrl, dealershipId) =>
  `${String(supabaseUrl || '').replace(/\/+$/, '')}/functions/v1/payments?dealer=${dealershipId}`;
