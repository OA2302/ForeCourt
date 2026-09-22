import { cardUrl, cardSrcSet, isImageLogo, prettySize } from './image';

const BUCKET = 'https://abc.supabase.co/storage/v1/object/public/photos';

describe('cardUrl', () => {
  it('finds the small copy beside a WebP in our own bucket', () => {
    expect(cardUrl(`${BUCKET}/dl-1/1700000-ab12.webp`))
      .toBe(`${BUCKET}/dl-1/1700000-ab12-c.webp`);
  });

  it('keeps a query string where it was', () => {
    expect(cardUrl(`${BUCKET}/dl-1/x.webp?v=2`)).toBe(`${BUCKET}/dl-1/x-c.webp?v=2`);
  });

  // A srcset candidate that 404s does not fall back — it fails to draw. So
  // everything below has to return null rather than guess.
  it('refuses a JPEG, which has no small copy', () => {
    expect(cardUrl(`${BUCKET}/dl-1/older-photo.jpg`)).toBeNull();
  });

  it('refuses a pasted link from somewhere else, even a .webp one', () => {
    expect(cardUrl('https://images.example.com/a-car.webp')).toBeNull();
    expect(cardUrl('https://upload.wikimedia.org/thumb/car.webp')).toBeNull();
  });

  it('refuses the logo bucket, which is not paired', () => {
    expect(cardUrl('https://abc.supabase.co/storage/v1/object/public/brand/dl-1/logo.webp')).toBeNull();
  });

  it('refuses a data URL, which demo mode uses', () => {
    expect(cardUrl('data:image/webp;base64,AAAA')).toBeNull();
  });

  it('survives nothing at all', () => {
    expect(cardUrl(null)).toBeNull();
    expect(cardUrl('')).toBeNull();
    expect(cardUrl(undefined)).toBeNull();
  });
});

describe('cardSrcSet', () => {
  it('offers the small file first and the big one for dense screens', () => {
    const out = cardSrcSet(`${BUCKET}/dl-1/x.webp`);
    expect(out.srcSet).toBe(`${BUCKET}/dl-1/x-c.webp 760w, ${BUCKET}/dl-1/x.webp 1600w`);
    expect(out.sizes).toMatch(/max-width/);
  });

  // Spread onto an <img>, an empty object adds no attributes at all — the
  // photo is served exactly as it was before any of this existed.
  it('adds nothing when there is no small copy', () => {
    expect(cardSrcSet(`${BUCKET}/dl-1/old.jpg`)).toEqual({});
    expect(cardSrcSet('')).toEqual({});
  });
});

describe('isImageLogo', () => {
  it('tells an uploaded mark from an emoji', () => {
    expect(isImageLogo('https://x/logo.png')).toBe(true);
    expect(isImageLogo('data:image/png;base64,AA')).toBe(true);
    expect(isImageLogo('🚘')).toBe(false);
    expect(isImageLogo('')).toBe(false);
  });
});

describe('prettySize', () => {
  it('reads the way a person would say it', () => {
    expect(prettySize(900)).toBe('1 KB');
    expect(prettySize(250 * 1024)).toBe('250 KB');
    expect(prettySize(3.5 * 1024 * 1024)).toBe('3.5 MB');
  });
});
