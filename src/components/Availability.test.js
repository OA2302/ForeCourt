import { availability, isOut, unitsLeft } from './Availability';

const car = (extra = {}) => ({ stock: 1, highDemand: false, ...extra });

describe('unitsLeft', () => {
  it('never goes below zero', () => {
    expect(unitsLeft(car({ stock: 1 }), 3)).toBe(0);
    expect(unitsLeft(car({ stock: 3 }), 1)).toBe(2);
  });
});

describe('isOut — for sale', () => {
  it('is out with no stock', () => {
    expect(isOut(car({ stock: 0 }), 0, 'sale')).toBe(true);
  });

  it('is out when every unit is spoken for', () => {
    expect(isOut(car({ stock: 2 }), 2, 'sale')).toBe(true);
    expect(isOut(car({ stock: 2 }), 1, 'sale')).toBe(false);
  });
});

describe('isOut — for hire', () => {
  it('is NOT out just because today is booked — dates decide, not a day count', () => {
    expect(isOut(car({ stock: 1 }), 1, 'rent')).toBe(false);
    expect(isOut(car({ stock: 3 }), 3, 'rent')).toBe(false);
  });

  it('is out only when there is nothing in the fleet', () => {
    expect(isOut(car({ stock: 0 }), 0, 'rent')).toBe(true);
  });
});

describe('availability labels — for hire', () => {
  it('says available when nothing holds it', () => {
    expect(availability(car(), 'rent', 0).label).toBe('Available');
  });

  it('says out today, not booked, when someone else has it right now', () => {
    const a = availability(car({ stock: 1 }), 'rent', 1);
    expect(a.key).toBe('busy');
    expect(a.label).toBe('Out today — book ahead');
  });

  it('only says booked when it is the shopper’s own booking', () => {
    const a = availability(car({ stock: 1 }), 'rent', 1, true);
    expect(a.key).toBe('mine');
    expect(a.label).toBe('You have this booked');
  });

  it('says not in the fleet when stock is zero', () => {
    expect(availability(car({ stock: 0 }), 'rent', 0).label).toBe('Not in the fleet');
  });
});

describe('availability labels — for sale', () => {
  it('reserved is not sold out — the deal can still fall through', () => {
    expect(availability(car({ stock: 1 }), 'sale', 1).label).toBe('Reserved');
    expect(availability(car({ stock: 0 }), 'sale', 0).label).toBe('Sold out');
  });

  it('flags high demand while stock is left', () => {
    expect(availability(car({ highDemand: true }), 'sale', 0).label).toBe('Selling fast');
  });
});
