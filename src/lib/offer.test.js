import { stockFor, imagesFor, descriptionFor, videoFor } from './offer';

const car = (extra = {}) => ({
  stock: 2,
  images: ['sale-1.jpg', 'sale-2.jpg'],
  description: 'Bought to be driven.',
  video: 'https://youtu.be/sale',
  ...extra,
});

describe('stockFor', () => {
  it('uses the sale count for a sale', () => {
    expect(stockFor(car(), 'sale')).toBe(2);
  });

  it('keeps the hire fleet separate from the forecourt count', () => {
    expect(stockFor(car({ rentStock: 4 }), 'rent')).toBe(4);
    expect(stockFor(car({ rentStock: 4 }), 'sale')).toBe(2);
  });

  it('falls back to the sale count when no hire fleet is set', () => {
    expect(stockFor(car({ rentStock: null }), 'rent')).toBe(2);
    expect(stockFor(car({ rentStock: '' }), 'rent')).toBe(2);
  });

  it('treats a hire fleet of zero as zero, not as unset', () => {
    expect(stockFor(car({ rentStock: 0 }), 'rent')).toBe(0);
  });

  it('never goes negative', () => {
    expect(stockFor(car({ stock: -3 }), 'sale')).toBe(0);
  });
});

describe('imagesFor', () => {
  it('shows the hire photos when there are any', () => {
    expect(imagesFor(car({ rentImages: ['hire-1.jpg'] }), 'rent')).toEqual(['hire-1.jpg']);
  });

  it('falls back to the sale photos when the hire set is empty', () => {
    expect(imagesFor(car({ rentImages: [] }), 'rent')).toEqual(['sale-1.jpg', 'sale-2.jpg']);
    expect(imagesFor(car(), 'rent')).toEqual(['sale-1.jpg', 'sale-2.jpg']);
  });

  it('never gives the hire photos to the sale listing', () => {
    expect(imagesFor(car({ rentImages: ['hire-1.jpg'] }), 'sale')).toEqual(['sale-1.jpg', 'sale-2.jpg']);
  });

  it('is an empty array, not undefined, with no photos at all', () => {
    expect(imagesFor({ }, 'sale')).toEqual([]);
  });
});

describe('descriptionFor', () => {
  it('prefers the hire copy on the hire listing', () => {
    expect(descriptionFor(car({ rentDescription: 'A loud weekend.' }), 'rent')).toBe('A loud weekend.');
  });

  it('falls back to the sale copy when the hire copy is blank', () => {
    expect(descriptionFor(car({ rentDescription: '' }), 'rent')).toBe('Bought to be driven.');
  });

  it('leaves the sale listing alone', () => {
    expect(descriptionFor(car({ rentDescription: 'A loud weekend.' }), 'sale')).toBe('Bought to be driven.');
  });
});

describe('videoFor', () => {
  it('prefers the hire clip, falls back to the sale one', () => {
    expect(videoFor(car({ rentVideo: 'https://youtu.be/hire' }), 'rent')).toBe('https://youtu.be/hire');
    expect(videoFor(car({ rentVideo: '' }), 'rent')).toBe('https://youtu.be/sale');
    expect(videoFor(car({ rentVideo: 'https://youtu.be/hire' }), 'sale')).toBe('https://youtu.be/sale');
  });
});
