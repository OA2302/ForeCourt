/**
 * What the platform calls itself.
 *
 * Everything user-facing says `brand()` rather than "Forecourt", so the name
 * can be changed once in the platform console and every page follows.
 *
 * It is read synchronously, from a copy kept in this browser, because it
 * appears in page titles and headings that render before any request could
 * come back — a name that flickered from one word to another on every load
 * would be worse than not being changeable at all. The real value is fetched
 * straight afterwards, and a browser that has never been here simply shows
 * the default for one render.
 */
export const DEFAULT_BRAND = 'Forecourt';
const CACHE_KEY = 'forecourt.brand';

const cached = () => {
  try { return localStorage.getItem(CACHE_KEY) || DEFAULT_BRAND; }
  catch { return DEFAULT_BRAND; }   // private mode, blocked storage
};

let current = cached();

/** The platform's name, right now. Safe to call anywhere, including at module load. */
export const brand = () => current;

/** The possessive form, which "Forecourt's" and "Atlas'" do differently. */
export const brandOwns = () => (/s$/i.test(current) ? `${current}’` : `${current}’s`);

/**
 * Takes the name the server holds. Returns true when it differs from what
 * has already been rendered, which is the caller's cue to re-render.
 */
export function applyBrand(name) {
  const clean = String(name || '').trim() || DEFAULT_BRAND;
  if (clean === current) return false;
  current = clean;
  try { localStorage.setItem(CACHE_KEY, clean); } catch { /* nothing to cache to */ }
  return true;
}
