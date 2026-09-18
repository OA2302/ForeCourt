import { IInstagram, IFacebook, ITikTok, IX, IWhatsApp, IMail, IPhone } from '../components/Icons';

/**
 * A dealer types whatever they have to hand — "@vertexmiami", "vertexmiami",
 * or the whole link copied from their browser — so every one of those has to
 * land on the same profile. Anything that already starts with http is trusted
 * as-is; a bare handle is built into the platform's own URL.
 *
 * `at` says whether the platform writes its names with an @, so the handle
 * shown in the footer reads the way it does on the platform itself.
 */
const PLATFORMS = [
  { key: 'socialInstagram', label: 'Instagram', Icon: IInstagram, at: true, url: (h) => `https://instagram.com/${h}` },
  { key: 'socialFacebook', label: 'Facebook', Icon: IFacebook, at: false, url: (h) => `https://facebook.com/${h}` },
  { key: 'socialTiktok', label: 'TikTok', Icon: ITikTok, at: true, url: (h) => `https://tiktok.com/@${h}` },
  { key: 'socialX', label: 'X', Icon: IX, at: true, url: (h) => `https://x.com/${h}` },
  // WhatsApp has no handles — a chat opens on a phone number, digits only.
  { key: 'socialWhatsapp', label: 'WhatsApp', Icon: IWhatsApp, phone: true, url: (n) => `https://wa.me/${n}` },
];

const handleOf = (raw) => raw.replace(/^@+/, '').replace(/\/+$/, '').trim();
const isUrl = (v) => /^https?:\/\//i.test(v);

/** The href for one field, or null when there is nothing usable in it. */
export function socialHref(platform, raw) {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  if (isUrl(value)) return value;

  if (platform.phone) {
    const digits = value.replace(/\D/g, '');
    return digits.length >= 7 ? platform.url(digits) : null;
  }

  const handle = handleOf(value);
  return handle ? platform.url(encodeURIComponent(handle)) : null;
}

/**
 * What to print beside the icon — the name people would search for, not the
 * link. "https://instagram.com/vertexmiami/" reads as "@vertexmiami". A link
 * with no usable name in it (a bare domain, a profile.php?id=… page) falls
 * back to the platform's own name rather than printing a mess.
 */
export function socialDisplay(platform, raw) {
  const value = String(raw ?? '').trim();
  if (!value) return '';

  if (platform.phone) {
    if (!isUrl(value)) return value;
    const digits = value.replace(/\D/g, '');
    return digits ? `+${digits}` : platform.label;
  }

  let name = value;
  if (isUrl(value)) {
    try {
      const segs = new URL(value).pathname.split('/').filter(Boolean);
      name = segs[segs.length - 1] || '';
    } catch { name = ''; }
  }
  name = decodeURIComponent(handleOf(name));
  if (!name || /\.(php|html?)$/i.test(name) || name.length > 40) return platform.label;
  return platform.at ? `@${name}` : name;
}

/**
 * The social icons a storefront shows — only the ones the dealer actually
 * filled in, in a fixed order. An empty field is not an empty icon; it is no
 * icon at all.
 */
export function socialLinks(dealership) {
  return PLATFORMS
    .map((p) => ({
      key: p.key, label: p.label, Icon: p.Icon,
      href: socialHref(p, dealership?.[p.key]),
      display: socialDisplay(p, dealership?.[p.key]),
      external: true,
    }))
    .filter((p) => p.href);
}

/**
 * Every way to reach a dealership, in the order people reach for them: write,
 * call, message, then follow. Each one is only there when the dealer filled
 * it in — two numbers when they gave a call number and a WhatsApp one, one
 * when they gave one, none when they gave none.
 */
export function contactLinks(dealership) {
  const email = String(dealership?.email ?? '').trim();
  const phone = String(dealership?.phone ?? '').trim();
  const socials = socialLinks(dealership);

  return [
    email && { key: 'email', label: 'Email', Icon: IMail, href: `mailto:${email}`, display: email, external: false },
    phone && { key: 'phone', label: 'Call', Icon: IPhone, href: `tel:${phone.replace(/[^\d+]/g, '')}`, display: phone, external: false },
    ...socials.filter((s) => s.key === 'socialWhatsapp'),
    ...socials.filter((s) => s.key !== 'socialWhatsapp'),
  ].filter(Boolean);
}

export const SOCIAL_FIELDS = PLATFORMS.map(({ key, label, Icon, phone }) => ({ key, label, Icon, phone: Boolean(phone) }));
