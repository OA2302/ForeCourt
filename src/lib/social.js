import { IInstagram, IFacebook, ITikTok, IX, IWhatsApp } from '../components/Icons';

/**
 * A dealer types whatever they have to hand — "@vertexmiami", "vertexmiami",
 * or the whole link copied from their browser — so every one of those has to
 * land on the same profile. Anything that already starts with http is trusted
 * as-is; a bare handle is built into the platform's own URL.
 */
const PLATFORMS = [
  { key: 'socialInstagram', label: 'Instagram', Icon: IInstagram, url: (h) => `https://instagram.com/${h}` },
  { key: 'socialFacebook', label: 'Facebook', Icon: IFacebook, url: (h) => `https://facebook.com/${h}` },
  { key: 'socialTiktok', label: 'TikTok', Icon: ITikTok, url: (h) => `https://tiktok.com/@${h}` },
  { key: 'socialX', label: 'X', Icon: IX, url: (h) => `https://x.com/${h}` },
  // WhatsApp has no handles — a chat opens on a phone number, digits only.
  { key: 'socialWhatsapp', label: 'WhatsApp', Icon: IWhatsApp, phone: true, url: (n) => `https://wa.me/${n}` },
];

const handleOf = (raw) => raw.replace(/^@+/, '').replace(/\/+$/, '').trim();

/** The href for one field, or null when there is nothing usable in it. */
export function socialHref(platform, raw) {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;

  if (platform.phone) {
    const digits = value.replace(/\D/g, '');
    return digits.length >= 7 ? platform.url(digits) : null;
  }

  const handle = handleOf(value);
  return handle ? platform.url(encodeURIComponent(handle)) : null;
}

/**
 * The icons a storefront footer should show — only the ones the dealer
 * actually filled in, in a fixed order. An empty field is not an empty icon;
 * it is no icon at all.
 */
export function socialLinks(dealership) {
  return PLATFORMS
    .map((p) => ({ key: p.key, label: p.label, Icon: p.Icon, href: socialHref(p, dealership?.[p.key]) }))
    .filter((p) => p.href);
}

export const SOCIAL_FIELDS = PLATFORMS.map(({ key, label, Icon, phone }) => ({ key, label, Icon, phone: Boolean(phone) }));
