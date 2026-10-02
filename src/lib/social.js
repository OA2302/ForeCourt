import { IInstagram, IFacebook, ITikTok, IX, IWhatsApp, IMail, IPhone } from '../components/Icons';
import { moneyIn } from './money';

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

/**
 * The country code for numbers a dealer types the local way, from the
 * currency they trade in. A Nigerian dealer writes "0803 123 4567"; WhatsApp
 * needs 2348031234567, with no plus and no leading zero, or the chat link
 * opens on nobody. Currencies shared by many countries have no entry: there
 * the number has to carry its own code.
 */
const DIAL = { NGN: '234', GHS: '233', KES: '254', UGX: '256', TZS: '255', ZAR: '27', GBP: '44', USD: '1', CAD: '1' };

/**
 * A WhatsApp number in the form wa.me takes, or null when there isn't one.
 * Accepts it however it was typed: "0803 123 4567", "+234 803 123 4567",
 * "2348031234567", or a wa.me link pasted whole.
 */
export function waNumber(raw, dealership) {
  let value = String(raw ?? '').trim();
  if (!value) return null;
  const linked = value.match(/wa\.me\/(\+?\d+)/i) || value.match(/[?&]phone=(\+?\d+)/i);
  if (linked) value = linked[1];

  const international = value.startsWith('+') || value.startsWith('00');
  let digits = value.replace(/\D/g, '');
  if (value.startsWith('00')) digits = digits.slice(2);
  if (!international) {
    const code = DIAL[String(dealership?.currency || '').toUpperCase()];
    if (digits.startsWith('0')) {
      if (!code) return null;
      digits = code + digits.replace(/^0+/, '');
    } else if (code && !digits.startsWith(code)) {
      // "803 123 4567", or a US number with no 1 in front.
      if ((code === '234' && digits.length === 10) || (code === '1' && digits.length === 10)) digits = code + digits;
    }
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/** The href for one field, or null when there is nothing usable in it. */
export function socialHref(platform, raw, dealership) {
  const value = String(raw ?? '').trim();
  if (!value) return null;

  if (platform.phone) {
    const number = waNumber(value, dealership);
    return number ? platform.url(number) : null;
  }
  if (isUrl(value)) return value;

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
      href: socialHref(p, dealership?.[p.key], dealership),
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

/**
 * The message a buyer sends from a car, already typed: hello, which car, the
 * price, and the one question Nigerian buyers actually ask, "what's your last
 * price?", unless the dealer has marked the price fixed. The link back to the
 * car goes on its own line, where WhatsApp turns it into a photo preview.
 */
export function whatsappText({ dealership, vehicle, mode, link, brandName }) {
  const money = moneyIn(dealership?.currency);
  const car = [vehicle?.year, vehicle?.name].filter(Boolean).join(' ');
  const fixed = vehicle?.priceTerms === 'fixed';
  const hello = dealership?.name ? `Hello ${dealership.name}, good day.` : 'Hello, good day.';
  const ask = mode === 'rent'
    ? `I'd like to hire the ${car} (${money(vehicle?.dailyRate)} a day). ${fixed ? 'Is it free for the days I need?' : 'Is it free, and can we talk about the price?'}`
    : `I saw this ${car} (${money(vehicle?.price)}) on your ${brandName || 'online'} page. ${fixed ? "Is it still available? I'd like to know more about it." : "Is it still available, and what's your last price?"}`;
  return [`${hello} ${ask}`, link].filter(Boolean).join('\n');
}

/** What the link under a car says: negotiating, unless the price is fixed. */
export const whatsappLabel = (vehicle) => (vehicle?.priceTerms === 'fixed' ? 'Chat on WhatsApp' : 'Negotiate on WhatsApp');

/**
 * The chat link for one car, or null when the dealer has no usable WhatsApp
 * number or has switched the link off.
 */
export function carWhatsapp({ dealership, vehicle, mode, link, brandName }) {
  if (dealership?.waOnCars === false) return null;
  const number = waNumber(dealership?.socialWhatsapp, dealership);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(whatsappText({ dealership, vehicle, mode, link, brandName }))}`;
}

export const SOCIAL_FIELDS = PLATFORMS.map(({ key, label, Icon, phone }) => ({ key, label, Icon, phone: Boolean(phone) }));
