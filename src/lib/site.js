/**
 * Where storefronts live.
 *
 * By default a storefront is /d/<slug> on the platform's own address. Once
 * the platform has a domain of its own, with a wildcard record pointing every
 * subdomain at the app, the console can switch storefronts to
 * <slug>.<domain>. The switch only changes the links the app hands out; a
 * subdomain address works as soon as the domain is saved, and an old /d/
 * link forwards to the new address once the switch is on.
 *
 * Like the brand name, this is read synchronously from a copy kept in the
 * browser, because the router needs it on the first render. A first visit
 * straight to a subdomain has no copy yet, so the app waits for the real
 * value before it routes (see needsSite).
 */
const CACHE_KEY = 'forecourt.site';
const EMPTY = { domain: '', subdomains: false, known: false };

/**
 * Subdomains that are never a storefront: the platform's own addresses, and
 * the ones a mail or DNS setup might need. The database refuses these as
 * dealership addresses (reserved_slug in schema.sql); keep the two in step.
 */
export const RESERVED = new Set([
  'www', 'app', 'api', 'admin', 'mail', 'email', 'smtp', 'ftp', 'dashboard', 'platform',
  'account', 'auth', 'pay', 'static', 'assets', 'cdn', 'help', 'support', 'blog', 'status', 'docs', 'd', 'car',
]);

const read = () => {
  try {
    const s = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return s && typeof s.domain === 'string' ? { domain: s.domain, subdomains: Boolean(s.subdomains), known: true } : EMPTY;
  } catch { return EMPTY; }
};

let current = read();

/** The storefront domain and whether storefronts use it, right now. */
export const site = () => current;

/**
 * Takes what the server holds. Returns true when it differs from what was
 * rendered, which is the caller's cue to re-render.
 */
export function applySite({ domain, subdomains } = {}) {
  const next = { domain: String(domain || '').toLowerCase(), subdomains: Boolean(domain && subdomains), known: true };
  const moved = next.domain !== current.domain || next.subdomains !== current.subdomains || !current.known;
  current = next;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ domain: next.domain, subdomains: next.subdomains })); }
  catch { /* nothing to cache to */ }
  return moved;
}

/** The storefront an address is for, when it is one of the platform's subdomains. */
export function hostSlug(hostname = window.location.hostname, domain = current.domain) {
  if (!domain) return null;
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  const root = domain.toLowerCase();
  if (!host.endsWith(`.${root}`)) return null;
  const label = host.slice(0, -(root.length + 1));
  if (!label || label.includes('.') || RESERVED.has(label)) return null;
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label) ? label : null;
}

/** Whether this page is the platform's own domain, rather than a preview or local copy. */
export const onMainDomain = (hostname = window.location.hostname) => {
  const { domain } = current;
  const host = String(hostname || '').toLowerCase();
  return Boolean(domain) && (host === domain || host === `www.${domain}`);
};

/**
 * Before the first render: a visitor who has never been here, on an address
 * that could be a storefront subdomain, has to wait for the real setting, or
 * the router would show them the marketing site instead of the dealership.
 */
export const needsSite = (hostname = window.location.hostname) => (
  !current.known
  && hostname.split('.').length >= 3
  && !/(^|\.)(vercel\.app|localhost)$/.test(hostname)
  && !/^[\d.]+$/.test(hostname)
);

/** The platform's own address, for links out of a storefront subdomain. */
const mainOrigin = () => (hostSlug() ? `https://${current.domain}` : window.location.origin);

/** A full link to a page of the platform itself, from wherever this page is. */
export const mainHref = (path = '/') => (hostSlug() ? `${mainOrigin()}${path}` : path);

const tail = (carId) => (carId ? `/car/${encodeURIComponent(carId)}` : '');

/** A storefront's address to share: absolute, so it works in a message or an email. */
export function storeUrl(slug, carId = null) {
  if (current.subdomains && current.domain) return `https://${slug}.${current.domain}${tail(carId)}`;
  return `${mainOrigin()}/d/${encodeURIComponent(slug)}${tail(carId)}`;
}

/**
 * A storefront's address for a link inside the app: a path when it is this
 * same address, a full URL when it is another one.
 */
export function storeHref(slug, carId = null) {
  if (hostSlug() === slug) return tail(carId) || '/';
  if (current.subdomains && current.domain) return storeUrl(slug, carId);
  return hostSlug() ? storeUrl(slug, carId) : `/d/${encodeURIComponent(slug)}${tail(carId)}`;
}

/** How a storefront's address reads in a sentence: "northgate.forecourt.ng" or "/d/northgate". */
export const storeLabel = (slug) => (current.subdomains && current.domain
  ? `${slug || '…'}.${current.domain}`
  : `/d/${slug || '…'}`);

/** What sits either side of the address field: "/d/" before it, or ".forecourt.ng" after. */
export const addressParts = () => (current.subdomains && current.domain
  ? { before: '', after: `.${current.domain}` }
  : { before: '/d/', after: '' });
