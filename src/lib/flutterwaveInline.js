/**
 * Flutterwave's card popup, opened over Forecourt instead of sending the buyer
 * to Flutterwave's own page. The card number goes into Flutterwave's frame,
 * never into Forecourt's code, and the bank's one-time code is asked for in
 * the same popup.
 *
 * What the popup says when it closes is only a hint: the payment counts once
 * the server has asked Flutterwave itself ("verify"), the same as after a
 * redirect.
 */
const SCRIPT = 'https://checkout.flutterwave.com/v3.js';
let loading = null;

/** Loads Flutterwave's script once; rejects if it can't be reached. */
export function loadFlutterwave() {
  if (typeof window !== 'undefined' && typeof window.FlutterwaveCheckout === 'function') return Promise.resolve();
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    const timer = setTimeout(() => { loading = null; reject(new Error('Flutterwave took too long to load.')); }, 20000);
    s.onload = () => {
      clearTimeout(timer);
      if (typeof window.FlutterwaveCheckout === 'function') resolve();
      else { loading = null; reject(new Error('Flutterwave did not load properly.')); }
    };
    s.onerror = () => { clearTimeout(timer); loading = null; s.remove(); reject(new Error("Couldn't reach Flutterwave. Check your connection.")); };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * Opens the popup. Resolves { completed } once it closes: completed is true
 * when Flutterwave reported the payment done, false when the buyer closed it.
 */
export async function openFlutterwaveCard(config) {
  await loadFlutterwave();
  return new Promise((resolve) => {
    let settled = false;
    const finish = (completed) => { if (!settled) { settled = true; resolve({ completed }); } };
    const modal = window.FlutterwaveCheckout({
      ...config,
      callback: (response) => {
        const ok = ['successful', 'completed'].includes(String(response?.status || '').toLowerCase());
        try { modal?.close?.(); } catch { /* already closing */ }
        finish(ok);
      },
      onclose: () => finish(false),
    });
  });
}
