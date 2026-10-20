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
const dns = require('dns');
const https = require('https');
const net = require('net');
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

/**
 * Addresses no photo lives at: this machine, private networks, link-local
 * (where cloud metadata answers), carrier NAT, multicast and the rest of the
 * reserved ranges, in IPv4 and IPv6, and IPv4 dressed up as IPv6.
 */
function privateAddress(ip) {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (net.isIPv4(v4)) {
    const [a, b] = v4.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
      || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const low = ip.toLowerCase();
  return low === '::' || low === '::1' || /^f[cd]/.test(low) || /^fe[89ab]/.test(low) || low.startsWith('ff');
}

/**
 * The name resolved and checked at the moment of connecting, not before:
 * a hostname that looks public but points inside (or is switched to point
 * inside between a check and the fetch) is refused. Dealers choose their
 * own photo addresses, so this is the only thing standing between one and
 * the network this runs on.
 */
function checkedLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true }, (err, addresses) => {
    if (err) { callback(err); return; }
    const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: net.isIPv6(addresses) ? 6 : 4 }];
    if (!list.length || list.some((a) => privateAddress(a.address))) {
      callback(new Error('That address is not on the public internet'));
      return;
    }
    if (options && options.all) callback(null, list);
    else callback(null, list[0].address, list[0].family);
  });
}

function fetchImage(raw) {
  const url = safe(raw);
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    // No redirects: a public address that bounces somewhere private is refused, not followed.
    const req = https.get(url, { lookup: checkedLookup, timeout: 5000, headers: { Accept: 'image/*', 'User-Agent': 'Mozilla/5.0 (compatible; ForecourtPreview/1.0)' } }, (res) => {
      const big = Number(res.headers['content-length'] || 0) > MAX_BYTES;
      if (res.statusCode !== 200 || !/^image\//i.test(res.headers['content-type'] || '') || big) {
        res.resume();
        resolve(null);
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_BYTES) { req.destroy(); resolve(null); return; }
        chunks.push(c);
      });
      res.on('end', () => resolve(size > MAX_BYTES ? null : Buffer.concat(chunks)));
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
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
