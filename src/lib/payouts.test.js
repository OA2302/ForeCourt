import { canPayIntoBank, keyProblem, payoutSummary, dealerWebhookUrl } from './payouts';

describe('canPayIntoBank', () => {
  it('is for naira storefronts — Forecourt’s Paystack settles in naira', () => {
    expect(canPayIntoBank('NGN')).toBe(true);
    expect(canPayIntoBank('ngn')).toBe(true);
  });
  it('points everyone else at their own keys', () => {
    expect(canPayIntoBank('USD')).toBe(false);
    expect(canPayIntoBank('GBP')).toBe(false);
    expect(canPayIntoBank(undefined)).toBe(false);
  });
});

describe('keyProblem', () => {
  const sk = `sk_live_${'a1'.repeat(20)}`;

  it('accepts a real-looking secret key', () => {
    expect(keyProblem('paystack', sk)).toBeNull();
    expect(keyProblem('paystack', `  ${sk}  `)).toBeNull();
    expect(keyProblem('stripe', `sk_test_${'x'.repeat(24)}`, `whsec_${'y'.repeat(24)}`)).toBeNull();
  });

  it('catches the public key, the usual mistake', () => {
    expect(keyProblem('paystack', `pk_live_${'a'.repeat(30)}`)).toMatch(/public key/);
  });

  it('catches something that is not a key at all', () => {
    expect(keyProblem('paystack', '')).toMatch(/Paste/);
    expect(keyProblem('paystack', 'my password')).toMatch(/sk_live_/);
  });

  it('asks Stripe for its webhook signing secret too', () => {
    expect(keyProblem('stripe', sk)).toMatch(/whsec_/);
    expect(keyProblem('stripe', sk, 'not-a-secret')).toMatch(/whsec_/);
  });

  describe('Flutterwave, whose keys look nothing like the others', () => {
    const flw = `FLWSECK-${'a1b2c3d4'.repeat(4)}-X`;

    it('accepts a live and a test key', () => {
      expect(keyProblem('flutterwave', flw, 'my-secret-hash')).toBeNull();
      expect(keyProblem('flutterwave', `FLWSECK_TEST-${'9f'.repeat(16)}-X`, 'hash')).toBeNull();
    });

    it('catches the public key', () => {
      expect(keyProblem('flutterwave', `FLWPUBK-${'a'.repeat(30)}-X`, 'hash')).toMatch(/public key/);
    });

    it('will not take a Stripe key by mistake', () => {
      expect(keyProblem('flutterwave', sk, 'hash')).toMatch(/FLWSECK-/);
    });

    // It signs nothing, so the hash is the only thing between a real
    // notification and anyone who can guess the address.
    it('insists on the secret hash', () => {
      expect(keyProblem('flutterwave', flw)).toMatch(/secret hash/);
      expect(keyProblem('flutterwave', flw, '   ')).toMatch(/secret hash/);
    });
  });
});

describe('payoutSummary', () => {
  it('names the bank without the full account number', () => {
    expect(payoutSummary({ method: 'bank', bankName: 'Access Bank', accountLast4: '1234', accountName: 'ADENEKAN OKIKI' }))
      .toBe('Access Bank · ····1234 · ADENEKAN OKIKI');
  });
  it('shows only the end of a key, and says when it is a test key', () => {
    expect(payoutSummary({ method: 'paystack', keyHint: 'a1b2', live: true })).toBe('Your own Paystack · key ····a1b2');
    expect(payoutSummary({ method: 'stripe', keyHint: 'zz99', live: false })).toBe('Your own Stripe · key ····zz99 · test mode');
    expect(payoutSummary({ method: 'flutterwave', keyHint: 'ff10', live: true })).toBe('Your own Flutterwave · key ····ff10');
  });
  it('is nothing when nothing is set up', () => {
    expect(payoutSummary(null)).toBeNull();
  });
});

describe('dealerWebhookUrl', () => {
  it('points at the payments function, naming the dealer', () => {
    expect(dealerWebhookUrl('https://abc.supabase.co/', 'd-1')).toBe('https://abc.supabase.co/functions/v1/payments?dealer=d-1');
  });
});
