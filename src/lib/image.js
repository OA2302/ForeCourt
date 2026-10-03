/**
 * Client-side image prep for anything a dealer uploads. They will hand you a
 * 6 MB photo straight off a phone; the storefront needs a 1600px shot and a
 * 512px mark. Shrinking before the upload keeps us inside the bucket limits,
 * keeps storefronts fast, and is the difference between a photo that loads on
 * a phone on 3G and one that does not.
 */

/** Formats we hand through untouched — a canvas would flatten or freeze them. */
const AS_IS = ['image/svg+xml', 'image/gif'];

export const prettySize = (bytes) => (bytes > 1024 * 1024
  ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
  : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// Some phone pickers hand a photo over with no type at all, so the name counts too.
const IMAGE_NAME = /\.(jpe?g|png|webp|avif|heic|heif|gif|bmp)$/i;
const isHeic = (file) => /hei[cf]/i.test(file.type || '') || /\.hei[cf]$/i.test(file.name || '');

function checkFile(file) {
  if (!file) throw new Error('No file chosen.');
  if (!/^image\//.test(file.type || '') && !IMAGE_NAME.test(file.name || '')) {
    throw new Error('Pick a photo: JPG, PNG or WEBP.');
  }
}

const loadImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    // Samsung and some other Android phones save HEIC when "High efficiency
    // pictures" is on, and Chrome on Android cannot open it.
    reject(new Error(isHeic(file)
      ? 'This photo is saved as HEIC, which this browser can\'t open. In your camera settings, turn off '
        + '"High efficiency pictures" so photos save as JPG, then take or pick it again.'
      : 'That file is not a photo we can read.'));
  };
  img.src = url;
});

/**
 * WebP is about a third smaller than JPEG at the same quality and has been
 * supported everywhere that matters since 2020. Asked for a format it cannot
 * encode, canvas.toBlob quietly hands back a PNG instead — which for a
 * photograph is enormous — so the result is checked rather than trusted.
 */
let webpOk = null;
async function canWebp() {
  if (webpOk !== null) return webpOk;
  try {
    const c = document.createElement('canvas');
    c.width = 1; c.height = 1;
    const b = await new Promise((r) => c.toBlob(r, 'image/webp', 0.8));
    webpOk = Boolean(b) && b.type === 'image/webp';
  } catch { webpOk = false; }
  return webpOk;
}

const EXT = { 'image/webp': '.webp', 'image/jpeg': '.jpg', 'image/png': '.png' };
// What the storage bucket takes as it is, for a file small enough to keep.
const KEEPABLE = ['image/jpeg', 'image/png', 'image/webp'];

/** The picture drawn no bigger than `max` pixels on its long side. */
function drawTo(source, width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { canvas, scale };
}

// An iPhone caps the memory all of a page's canvases can hold together, and
// gives a canvas's share back only when it gets round to it. Shrinking one to
// nothing hands it back at once, so photo nine doesn't fail where one worked.
const release = (canvas) => { canvas.width = 0; canvas.height = 0; };

async function toFile(canvas, file, { quality, limit, keepAlpha = false, scale = 0 }) {
  // Transparency rules the format out: WebP keeps alpha, but a mark that has
  // to survive an old inbox or an email client is safer as a PNG.
  const type = keepAlpha && file.type !== 'image/jpeg'
    ? 'image/png'
    : (await canWebp()) ? 'image/webp' : 'image/jpeg';

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  // A phone that ran short of memory hands back nothing at all.
  if (!blob) throw new Error('This phone ran short of memory getting that photo ready. Try adding fewer at a time.');
  if (blob.size > limit) throw new Error('That image is too heavy even after resizing. Try a simpler one.');

  // Re-encoding can make a small, already-optimised file bigger. Keep
  // whichever is smaller, as long as the original was not oversized.
  if (scale === 1 && KEEPABLE.includes(file.type) && file.size <= blob.size) return file;

  const name = (file.name || 'image').replace(/\.[^.]+$/, '') + (EXT[blob.type] || '.jpg');
  return new File([blob], name, { type: blob.type });
}

// A small photo can only be stretched to fill the listing, and stretched is
// blurry. Better to say so now than to have buyers squint at it.
function checkSize(img, min) {
  if (min && Math.max(img.naturalWidth, img.naturalHeight) < min) {
    throw new Error(`That photo is only ${img.naturalWidth} by ${img.naturalHeight} pixels, so it would look blurry. `
      + `Use the original photo from your phone or camera, at least ${min} pixels across, not a screenshot.`);
  }
}

async function shrink(file, { max, limit, quality, keepAlpha, min = 0 }) {
  checkFile(file);
  if (AS_IS.includes(file.type)) {
    if (file.size > limit) throw new Error(`That file is ${prettySize(file.size)}. Keep it under ${prettySize(limit)}.`);
    return file;
  }
  const img = await loadImage(file);
  checkSize(img, min);
  const { canvas, scale } = drawTo(img, img.naturalWidth, img.naturalHeight, max);
  try {
    return await toFile(canvas, file, { quality, limit, keepAlpha, scale });
  } finally {
    release(canvas);
  }
}

/** A storefront mark: small, square-ish, transparency preserved. */
export const prepareLogo = (file) =>
  shrink(file, { max: 512, limit: 2 * 1024 * 1024, quality: 0.92, keepAlpha: true });

/**
 * A vehicle photo, and the same photo again small enough for a card, from
 * one opening of the file.
 *
 * The full one is 1600px: more than any screen draws it at — the detail
 * panel is about 560 CSS pixels, so 1120 on a retina display — at 0.86, which
 * keeps the fine detail in paintwork and badges. Anything under 1000px is
 * refused rather than stretched.
 *
 * The card one is 760px. A card is about 340 CSS pixels wide on a phone, so
 * 680 on a retina one; 760 covers that and the wider cards on a laptop. It is
 * offered through srcset beside the full one, so the grid downloads the
 * small file and the big one only loads when somebody opens the car.
 *
 * It used to open the original twice, at the same time. A 50 or 108
 * megapixel phone photo takes 200 to 430 MB to hold open, and twice that
 * could crash the tab on a budget phone. Now it is opened once, drawn at
 * 1600, and the card is drawn from that.
 */
export async function preparePhotos(file) {
  checkFile(file);
  const img = await loadImage(file);
  checkSize(img, 1000);
  const big = drawTo(img, img.naturalWidth, img.naturalHeight, 1600);
  img.onerror = null;
  img.src = '';   // let go of the full-size original
  try {
    const full = await toFile(big.canvas, file, { quality: 0.86, limit: 6 * 1024 * 1024, scale: big.scale });
    const small = drawTo(big.canvas, big.canvas.width, big.canvas.height, 760);
    try {
      const card = await toFile(small.canvas, file, { quality: 0.78, limit: 1024 * 1024 });
      return { full, card };
    } finally {
      release(small.canvas);
    }
  } finally {
    release(big.canvas);
  }
}

/**
 * Demo mode has no bucket, so photos are inlined as data URLs in localStorage —
 * a few full-size shots would blow the 5 MB quota and silently lose the lot.
 */
export const prepareDemoPhoto = (file) =>
  shrink(file, { max: 900, limit: 900 * 1024, quality: 0.7, keepAlpha: false });

export const toDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('Could not read that file.'));
  reader.readAsDataURL(file);
});

/** True when a dealership's `logo` is an uploaded image rather than an emoji. */
export const isImageLogo = (logo) => /^(https?:|data:image\/|blob:|\/)/i.test(String(logo || '').trim());

/**
 * The card-sized copy of a storefront photo, or null when there isn't one.
 *
 * Every photo this app uploads as WebP is written twice — `x.webp` and its
 * `x-c.webp` sibling — so the address of the small one can be worked out from
 * the big one rather than stored beside it. Two conditions, both checked,
 * because a srcset candidate that 404s does not fall back, it just fails to
 * draw: it has to live in our own photos bucket, and it has to be WebP, which
 * only the paired uploader and the backfill ever write. A pasted link or an
 * older JPEG returns null and the image is served exactly as before.
 */
export function cardUrl(url) {
  const u = String(url || '');
  if (!u.includes('/storage/v1/object/public/photos/')) return null;
  if (!/\.webp(\?|$)/i.test(u)) return null;
  return u.replace(/\.webp(\?|$)/i, '-c.webp$1');
}

/** srcset + sizes for a photo shown in a grid card, or nothing to add. */
export function cardSrcSet(url) {
  const card = cardUrl(url);
  if (!card) return {};
  return {
    srcSet: `${card} 760w, ${url} 1600w`,
    // One column at about 88% of a phone, three or four of roughly 340px on
    // anything wider — see .v-grid, which is minmax(290px, 1fr).
    sizes: '(max-width: 700px) 88vw, 340px',
  };
}
