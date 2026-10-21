/**
 * What the two link-preview functions share: reading a storefront and a car
 * through Supabase's public REST API, with the same public key the app uses,
 * so row-level security decides what a preview may show. A storefront that
 * is suspended, paused or not yet paid for returns nothing, and the preview
 * falls back to the platform's own name.
 */

const SUPABASE_URL = (process.env.REACT_APP_SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.REACT_APP_SUPABASE_ANON_KEY || process.env.REACT_APP_SUPABASE_PUBLISHABLE_KEY || '';

async function rest(path) {
  if (!SUPABASE_URL || !KEY) return null;
  // The newer publishable keys are not JWTs, so they go only in apikey.
  const headers = KEY.startsWith('sb_') ? { apikey: KEY } : { apikey: KEY, Authorization: `Bearer ${KEY}` };
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers, signal: AbortSignal.timeout(4000) });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{1,80}$/i;

/** The storefront, and the car if one was asked for, or a featured one to show for the storefront. */
async function lookup(slug, id) {
  if (!SLUG.test(String(slug || ''))) return { d: null, v: null };
  const [d] = (await rest(`dealerships?slug=eq.${encodeURIComponent(slug)}&select=id,slug,name,tagline,city,currency,logo&limit=1`)) || [];
  if (!d) return { d: null, v: null };
  // Every column rather than a list: a column added or dropped later must
  // never make the whole lookup fail on a database that doesn't match yet.
  const cols = '*';
  let v = null;
  if (UUID.test(String(id || ''))) {
    [v] = (await rest(`vehicles?id=eq.${id}&dealership_id=eq.${d.id}&select=${cols}&limit=1`)) || [];
  } else {
    [v] = (await rest(`vehicles?dealership_id=eq.${d.id}&status=eq.listed&select=${cols}&order=featured.desc,created_at.desc&limit=1`)) || [];
  }
  return { d, v: v || null };
}

/** The platform's own name, as staff set it in the console. */
async function brandName() {
  return (await settings()).brand;
}

/**
 * The name, and where storefronts live: every column, so a database without
 * the storefront-domain ones yet reads as "/d/ links".
 */
async function settings() {
  const [s] = (await rest('platform_settings?id=eq.1&select=*&limit=1')) || [];
  return {
    brand: (s && s.brand_name) || 'Forecourt',
    domain: String((s && s.store_domain) || '').toLowerCase(),
    subdomains: Boolean(s && s.store_domain && s.store_subdomains),
  };
}

// The same reserved list as src/lib/site.js and reserved_slug() in schema.sql.
const RESERVED = new Set([
  'www', 'app', 'api', 'admin', 'mail', 'email', 'smtp', 'ftp', 'dashboard', 'platform',
  'account', 'auth', 'pay', 'static', 'assets', 'cdn', 'help', 'support', 'blog', 'status', 'docs', 'd', 'car',
]);

/** The storefront a host is for, when it is one of the platform's subdomains: hostSlug() in src/lib/site.js. */
function hostSlug(host, domain) {
  if (!domain) return null;
  const h = String(host || '').toLowerCase().split(':')[0].replace(/\.$/, '');
  if (!h.endsWith(`.${domain}`)) return null;
  const label = h.slice(0, -(domain.length + 1));
  if (!label || label.includes('.') || RESERVED.has(label)) return null;
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label) ? label : null;
}

/** A storefront's address to share: storeUrl() in src/lib/site.js. */
function storeUrl(s, origin, slug, carId) {
  const tail = carId ? `/car/${carId}` : '';
  if (s.subdomains && s.domain) return `https://${slug}.${s.domain}${tail}`;
  return `${origin}/d/${encodeURIComponent(slug)}${tail}`;
}

const SYMBOL = { NGN: '₦', USD: '$', GBP: '£', EUR: '€', GHS: 'GH₵', KES: 'KSh ', ZAR: 'R', CAD: 'CA$', AED: 'AED ' };
const money = (n, currency) => {
  const c = String(currency || 'USD').toUpperCase();
  return `${SYMBOL[c] || `${c} `}${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
};
const unit = (currency) => (['GBP', 'USD'].includes(String(currency || '').toUpperCase()) ? 'mi' : 'km');

/** The card-sized copy of one of our own WebP photos: cardUrl() in src/lib/image.js. */
function cardUrl(url) {
  const u = String(url || '');
  if (!u.includes('/storage/v1/object/public/photos/') || !/\.webp(\?|$)/i.test(u)) return null;
  return u.replace(/\.webp(\?|$)/i, '-c.webp$1');
}

const isImageLogo = (logo) => /^https?:\/\//i.test(String(logo || '').trim());

/** The photos to try for a preview, smallest first. */
function imageCandidates(d, v) {
  const shots = v ? [...(v.images || []), ...(v.rent_images || [])] : [];
  const first = shots[0];
  const list = [];
  if (first) list.push(cardUrl(first), first);
  if (!v && d && isImageLogo(d.logo)) list.unshift(d.logo);
  return list.filter(Boolean);
}

/** A short, stable fingerprint, so a new photo gets a new preview address and caches never serve the old one. */
function fingerprint(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
}

module.exports = { lookup, brandName, settings, hostSlug, storeUrl, money, unit, imageCandidates, fingerprint, UUID };
