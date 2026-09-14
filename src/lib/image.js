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

const loadImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not an image we can read.')); };
  img.src = url;
});

async function shrink(file, { max, limit, quality, keepAlpha }) {
  if (!file) throw new Error('No file chosen.');
  if (!/^image\//.test(file.type || '')) throw new Error('Pick an image — PNG, JPG or WEBP.');

  if (AS_IS.includes(file.type)) {
    if (file.size > limit) throw new Error(`That file is ${prettySize(file.size)} — keep it under ${prettySize(limit)}.`);
    return file;
  }

  const img = await loadImage(file);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  if (scale === 1 && file.size <= limit) return file;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // PNG keeps transparency, which marks rely on; photographs go out as JPEG.
  const type = keepAlpha && file.type !== 'image/jpeg' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  if (!blob) return file;
  if (blob.size > limit) throw new Error('That image is too heavy even after resizing — try a simpler one.');

  const name = (file.name || 'image').replace(/\.[^.]+$/, '') + (type === 'image/jpeg' ? '.jpg' : '.png');
  return new File([blob], name, { type });
}

/** A storefront mark: small, square-ish, transparency preserved. */
export const prepareLogo = (file) =>
  shrink(file, { max: 512, limit: 2 * 1024 * 1024, quality: 0.92, keepAlpha: true });

/** A vehicle photo: wide, detailed, but never more than a phone can load fast. */
export const preparePhoto = (file) =>
  shrink(file, { max: 1600, limit: 6 * 1024 * 1024, quality: 0.86, keepAlpha: false });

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
