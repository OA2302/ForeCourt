import { socialLinks, contactLinks, waNumber, whatsappText, whatsappLabel, carWhatsapp } from './social';
import { distance } from './format';

const shown = (d) => Object.fromEntries(socialLinks(d).map((l) => [l.label, l.display]));

describe('the handle shown beside each icon', () => {
  it('reads as the name, whatever the dealer typed', () => {
    expect(shown({ socialInstagram: 'vertexmiami' }).Instagram).toBe('@vertexmiami');
    expect(shown({ socialInstagram: '@vertexmiami' }).Instagram).toBe('@vertexmiami');
    expect(shown({ socialInstagram: 'https://instagram.com/vertexmiami/' }).Instagram).toBe('@vertexmiami');
    expect(shown({ socialTiktok: 'https://www.tiktok.com/@vertex' }).TikTok).toBe('@vertex');
    expect(shown({ socialX: 'https://x.com/vertex_cars' }).X).toBe('@vertex_cars');
  });

  it('writes Facebook names without an @, the way Facebook does', () => {
    expect(shown({ socialFacebook: 'https://facebook.com/vertexgarage' }).Facebook).toBe('vertexgarage');
  });

  it('falls back to the platform name when the link carries no usable name', () => {
    expect(shown({ socialFacebook: 'https://facebook.com/profile.php?id=10001' }).Facebook).toBe('Facebook');
    expect(shown({ socialInstagram: 'https://instagram.com' }).Instagram).toBe('Instagram');
  });

  it('shows a WhatsApp number as typed', () => {
    expect(shown({ socialWhatsapp: '+1 305 555 0142' }).WhatsApp).toBe('+1 305 555 0142');
  });
});

describe('contactLinks', () => {
  const keys = (d) => contactLinks(d).map((c) => c.key);

  it('is empty when nothing is filled in', () => {
    expect(contactLinks({})).toEqual([]);
  });

  it('orders them write, call, message, then follow', () => {
    expect(keys({
      socialX: 'v', socialInstagram: 'v', socialWhatsapp: '+2348012345678', phone: '+1 305 555 0142', email: 'a@b.co',
    })).toEqual(['email', 'phone', 'socialWhatsapp', 'socialInstagram', 'socialX']);
  });

  it('gives two numbers only when there are two', () => {
    expect(keys({ phone: '+1 305 555 0142' })).toEqual(['phone']);
    expect(keys({ socialWhatsapp: '+1 305 555 0142' })).toEqual(['socialWhatsapp']);
  });

  it('builds a dialable tel: link and a mailto: link', () => {
    const [mail, call] = contactLinks({ email: 'sales@vertex.co', phone: '+1 (305) 555-0142' });
    expect(mail.href).toBe('mailto:sales@vertex.co');
    expect(call.href).toBe('tel:+13055550142');
    expect(call.display).toBe('+1 (305) 555-0142');
  });

  it('opens socials in a new tab but not email or phone', () => {
    const byKey = Object.fromEntries(contactLinks({ email: 'a@b.co', socialInstagram: 'v' }).map((c) => [c.key, c.external]));
    expect(byKey).toEqual({ email: false, socialInstagram: true });
  });
});

const hrefs = (d) => Object.fromEntries(socialLinks(d).map((l) => [l.label, l.href]));

describe('socialLinks', () => {
  it('shows nothing when no handles are set', () => {
    expect(socialLinks({})).toEqual([]);
    expect(socialLinks(null)).toEqual([]);
  });

  it('only shows the platforms that were filled in', () => {
    const labels = socialLinks({ socialInstagram: 'vertexmiami', socialFacebook: 'vertex' }).map((l) => l.label);
    expect(labels).toEqual(['Instagram', 'Facebook']);
  });

  it('treats a blank or whitespace-only field as not set', () => {
    expect(socialLinks({ socialX: '   ', socialTiktok: '' })).toEqual([]);
  });

  it('builds the same link from a handle, an @handle, or a trailing slash', () => {
    expect(hrefs({ socialInstagram: 'vertexmiami' }).Instagram).toBe('https://instagram.com/vertexmiami');
    expect(hrefs({ socialInstagram: '@vertexmiami' }).Instagram).toBe('https://instagram.com/vertexmiami');
    expect(hrefs({ socialInstagram: 'vertexmiami/' }).Instagram).toBe('https://instagram.com/vertexmiami');
  });

  it('keeps a full link exactly as the dealer pasted it', () => {
    expect(hrefs({ socialFacebook: 'https://facebook.com/pages/vertex-123' }).Facebook)
      .toBe('https://facebook.com/pages/vertex-123');
  });

  it('puts the @ back for TikTok, where the profile URL needs it', () => {
    expect(hrefs({ socialTiktok: '@vertex' }).TikTok).toBe('https://tiktok.com/@vertex');
  });

  it('turns a formatted phone number into a WhatsApp chat link', () => {
    expect(hrefs({ socialWhatsapp: '+1 (305) 555-0142' }).WhatsApp).toBe('https://wa.me/13055550142');
  });

  it('ignores a WhatsApp value too short to be a phone number', () => {
    expect(socialLinks({ socialWhatsapp: 'call us' })).toEqual([]);
  });

  it('keeps a fixed order regardless of which were set', () => {
    const labels = socialLinks({ socialWhatsapp: '+2348012345678', socialInstagram: 'v', socialX: 'v' })
      .map((l) => l.label);
    expect(labels).toEqual(['Instagram', 'X', 'WhatsApp']);
  });
});

describe('WhatsApp from a car', () => {
  const ng = { currency: 'NGN', name: 'Eko Crown Motors', socialWhatsapp: '+2348134990495' };
  const car = { year: 2020, name: 'Toyota Camry', price: 18500000, dailyRate: 60000 };
  const link = 'https://fore-court.vercel.app/d/eko-crown-motors/car/abc';

  it('reads a Nigerian number however it was typed', () => {
    for (const typed of ['+2348134990495', '08134990495', '0813 499 0495', '2348134990495', '8134990495', 'https://wa.me/2348134990495']) {
      expect(waNumber(typed, ng)).toBe('2348134990495');
    }
  });

  it('puts the country code on local numbers elsewhere, and refuses what it cannot place', () => {
    expect(waNumber('07700 900123', { currency: 'GBP' })).toBe('447700900123');
    expect(waNumber('305 555 0142', { currency: 'USD' })).toBe('13055550142');
    expect(waNumber('0612345678', { currency: 'EUR' })).toBeNull();
    expect(waNumber('12345', ng)).toBeNull();
  });

  it('fixes the footer link for a number typed the local way', () => {
    const wa = socialLinks({ ...ng, socialWhatsapp: '0813 499 0495' }).find((l) => l.label === 'WhatsApp');
    expect(wa.href).toBe('https://wa.me/2348134990495');
  });

  it('asks for the last price, unless the price is fixed', () => {
    const asked = whatsappText({ dealership: ng, vehicle: car, mode: 'sale', link, brandName: 'Forecourt' });
    expect(asked).toBe(`Hello Eko Crown Motors, good day. I saw this 2020 Toyota Camry (₦18,500,000) on your Forecourt page. Is it still available, and what's your last price?
${link}`);
    const fixed = whatsappText({ dealership: ng, vehicle: { ...car, priceTerms: 'fixed' }, mode: 'sale', link, brandName: 'Forecourt' });
    expect(fixed).toContain("Is it still available? I'd like to know more about it.");
    expect(fixed).not.toContain('last price');
    expect(whatsappText({ dealership: ng, vehicle: car, mode: 'rent', link })).toContain("I'd like to hire the 2020 Toyota Camry (₦60,000 a day)");
  });

  it('says negotiate, or chat for a fixed price', () => {
    expect(whatsappLabel(car)).toBe('Negotiate on WhatsApp');
    expect(whatsappLabel({ priceTerms: 'fixed' })).toBe('Chat on WhatsApp');
  });

  it('is a wa.me link, and nothing when switched off or without a number', () => {
    expect(carWhatsapp({ dealership: ng, vehicle: car, mode: 'sale', link })).toMatch(/^https:\/\/wa\.me\/2348134990495\?text=Hello%20Eko/);
    expect(carWhatsapp({ dealership: { ...ng, waOnCars: false }, vehicle: car, mode: 'sale', link })).toBeNull();
    expect(carWhatsapp({ dealership: { ...ng, socialWhatsapp: '' }, vehicle: car, mode: 'sale', link })).toBeNull();
  });

  it('shows kilometres on naira storefronts and miles on pound and dollar ones', () => {
    expect(distance(45000, ng)).toBe('45,000 km');
    expect(distance(45000, { currency: 'GBP' })).toBe('45,000 mi');
    expect(distance(0, ng)).toBe('—');
  });
});
