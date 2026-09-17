const KEY = 'forecourt.lastDealer';

/**
 * Which dealership's storefront a shopper was last on — so /account can look
 * and feel like part of that visit (their logo, their colours) instead of a
 * plain Forecourt page, without /account needing to live under a dealership's
 * own URL. Best-effort: private browsing or a blocked localStorage just means
 * the account page falls back to Forecourt's own look, nothing breaks.
 */
export const rememberDealer = (slug) => { try { localStorage.setItem(KEY, slug); } catch { /* private mode */ } };
export const lastDealer = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
