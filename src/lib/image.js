/**
 * Client-side image prep for uploaded logos. A dealer will hand you a 4 MB
 * phone photo of their signage; the storefront needs a 512px mark. Shrinking
 * before the upload keeps us under the bucket's limit and keeps storefronts
 * fast, and it is the difference between a logo that loads and one that does not.
 */

const MAX_BYTES = 2 * 1024 * 1024;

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

/**
 * Validates, then squares off and shrinks to `max` px on the long edge.
 * Returns a File ready to upload — the original when nothing needs doing.
 */
export async function prepareLogo(file, max = 512) {
  if (!file) throw new Error('No file chosen.');
  if (!/^image\//.test(file.type || '')) throw new Error('Pick an image — PNG, JPG, WEBP or SVG.');

  if (AS_IS.includes(file.type)) {
    if (file.size > MAX_BYTES) throw new Error(`That file is ${prettySize(file.size)} — keep logos under 2 MB.`);
    return file;
  }

  const img = await loadImage(file);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  if (scale === 1 && file.size <= MAX_BYTES) return file;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // PNG keeps transparency, which most marks rely on; photos go out as JPEG.
  const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));
  if (!blob) return file;
  if (blob.size > MAX_BYTES) throw new Error('That image is too heavy even after resizing — try a simpler one.');

  const name = (file.name || 'logo').replace(/\.[^.]+$/, '') + (type === 'image/jpeg' ? '.jpg' : '.png');
  return new File([blob], name, { type });
}

export const toDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('Could not read that file.'));
  reader.readAsDataURL(file);
});

/** True when a dealership's `logo` is an uploaded image rather than an emoji. */
export const isImageLogo = (logo) => /^(https?:|data:image\/|blob:|\/)/i.test(String(logo || '').trim());
