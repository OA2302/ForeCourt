/**
 * The page a link-preview bot sees for a storefront or one car.
 *
 * WhatsApp, Facebook, X and the rest read a link's preview from tags in the
 * HTML the server sends. The app is a single-page React app that writes its
 * tags after it loads, which those bots never wait for, so a shared car
 * showed as a bare link. vercel.json sends only those bots here, matched by
 * user agent; people still get the app itself, untouched and no slower.
 *
 * Once storefronts live on subdomains, the bot asks for / or /car/<id> on
 * <slug>.<domain>, and the storefront comes from the host instead of the
 * path. A bot asking for / on the platform's own domain gets the app's own
 * page, which already carries the platform's preview.
 */
const { lookup, settings, hostSlug, storeUrl, money, unit, imageCandidates, fingerprint, UUID } = require('./_shared');

/** The app's own index.html, for a bot that asked for the platform's home page. */
async function homePage(origin) {
  try {
    const r = await fetch(`${origin}/index.html`, { signal: AbortSignal.timeout(4000) });
    return r.ok ? r.text() : null;
  } catch {
    return null;
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

module.exports = async (req, res) => {
  const id = String(req.query.id || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const origin = `https://${host}`;
  const site = await settings();
  const brand = site.brand;
  const slug = String(req.query.slug || hostSlug(host, site.domain) || '');

  if (!slug && req.query.root) {
    const html = await homePage(origin);
    if (html) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400');
      res.status(200).send(html);
      return;
    }
  }

  const { d, v } = await lookup(slug, id);
  // Only a real car id makes a car preview; anything else is the storefront.
  const carPage = Boolean(d && v && UUID.test(id));
  // On a storefront subdomain, the platform's own address is the bare domain.
  const home = hostSlug(host, site.domain) ? `https://${site.domain}` : origin;
  const url = d ? storeUrl(site, home, d.slug, carPage ? v.id : null) : home;

  let title = brand;
  let description = 'Car dealerships, with their own storefront.';
  if (carPage) {
    const hire = !v.for_sale && v.for_rent;
    const price = hire ? `${money(v.daily_rate, d.currency)} a day` : money(v.price, d.currency);
    title = `${[v.year, v.name].filter(Boolean).join(' ')} · ${price}`;
    description = [
      `${d.name}${d.city ? `, ${d.city}` : ''}`,
      v.condition,
      Number(v.mileage) > 0 && `${Number(v.mileage).toLocaleString('en-US')} ${unit(d.currency)}`,
      v.transmission,
    ].filter(Boolean).join(' · ');
  } else if (d) {
    title = d.name;
    description = d.tagline || `Cars from ${d.name}${d.city ? ` in ${d.city}` : ''}, on ${brand}.`;
  }

  // The picture is made on request by preview-image, small enough for every
  // WhatsApp, and its address carries the photo's fingerprint so a changed
  // photo is never served from an old cache.
  const candidates = d ? imageCandidates(d, v) : [];
  const image = candidates.length
    ? `${origin}/api/preview-image?slug=${encodeURIComponent(d.slug)}${carPage ? `&id=${v.id}` : ''}&v=${fingerprint(candidates[0])}`
    : null;

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(brand)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
${image ? `<meta property="og:image" content="${esc(image)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="640">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(image)}">` : '<meta name="twitter:card" content="summary">'}
<link rel="canonical" href="${esc(url)}">
</head><body><p><a href="${esc(url)}">${esc(title)}</a></p><p>${esc(description)}</p></body></html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Prices change, so not for long; long enough that a busy share is one lookup.
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400');
  res.status(200).send(html);
};
