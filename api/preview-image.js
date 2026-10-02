/**
 * The picture in a WhatsApp preview: the car's first photo (or, for a
 * storefront, its logo or featured car), as a 640px JPEG of about 60–80 KB.
 *
 * WhatsApp drops previews over about 300 KB and is unreliable with WebP,
 * which is what this app stores, so the photo is converted here rather than
 * handed over as it is. Made once per photo, then served from Vercel's cache
 * for a year: the address carries the photo's fingerprint, so a new photo
 * gets a new address. That is about 70 KB of a buyer's data, once.
 */
const sharp = require('sharp');
const { lookup, imageCandidates } = require('./_shared');

const MAX_BYTES = 8 * 1024 * 1024;

/** Only public https images on a real hostname: never an address on a private network. */
function safe(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host.startsWith('[')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

async function fetchImage(raw) {
  const url = safe(raw);
  if (!url) return null;
  try {
    // No redirects: a public address that bounces somewhere private is refused, not followed.
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!res.ok || !/^image\//i.test(res.headers.get('content-type') || '')) return null;
    if (Number(res.headers.get('content-length') || 0) > MAX_BYTES) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > MAX_BYTES ? null : buf;
  } catch {
    return null;
  }
}

async function toJpeg(buf, quality) {
  return sharp(buf, { limitInputPixels: 40e6 })
    .rotate()
    .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();
}

module.exports = async (req, res) => {
  const { d, v } = await lookup(String(req.query.slug || ''), String(req.query.id || ''));
  if (!d) { res.status(404).end(); return; }

  for (const candidate of imageCandidates(d, v)) {
    const buf = await fetchImage(candidate);
    if (!buf) continue;
    try {
      let out = await toJpeg(buf, 72);
      if (out.length > 200 * 1024) out = await toJpeg(buf, 58);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Content-Length', String(out.length));
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, immutable');
      res.status(200).send(out);
      return;
    } catch {
      // Not an image sharp can read: try the next one.
    }
  }
  res.status(404).end();
};
