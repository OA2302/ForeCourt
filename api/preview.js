/**
 * The page a link-preview bot sees for a storefront or one car.
 *
 * WhatsApp, Facebook, X and the rest read a link's preview from tags in the
 * HTML the server sends. The app is a single-page React app that writes its
 * tags after it loads, which those bots never wait for, so a shared car
 * showed as a bare link. vercel.json sends only those bots here, matched by
 * user agent; people still get the app itself, untouched and no slower.
 */
const { lookup, brandName, money, unit, imageCandidates, fingerprint, UUID } = require('./_shared');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PRICE_WORDS = { negotiable: 'Negotiable', slightly: 'Slightly negotiable', fixed: 'Fixed price' };

module.exports = async (req, res) => {
  const slug = String(req.query.slug || '');
  const id = String(req.query.id || '');
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const origin = `https://${host}`;

  const [{ d, v }, brand] = await Promise.all([lookup(slug, id), brandName()]);
  // Only a real car id makes a car preview; anything else is the storefront.
  const carPage = Boolean(d && v && UUID.test(id));
  const url = d ? `${origin}/d/${encodeURIComponent(d.slug)}${carPage ? `/car/${v.id}` : ''}` : origin;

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
      PRICE_WORDS[v.price_terms],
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
