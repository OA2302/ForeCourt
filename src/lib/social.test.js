import { socialLinks } from './social';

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
