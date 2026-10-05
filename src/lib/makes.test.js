import fs from 'fs';
import path from 'path';
import { makeOf, plain, MAKE_FILES } from './makes';

const logo = (brand, name = '') => makeOf({ brand, name })?.src.replace(/^.*\/brands\//, '') ?? null;

test('the make a dealer types finds its logo, however they write it', () => {
  expect(logo('Toyota')).toBe('toyota.png');
  expect(logo('Mercedes-Benz')).toBe('mercedes-benz.png');
  expect(logo('mercedes benz')).toBe('mercedes-benz.png');
  expect(logo('Benz')).toBe('mercedes-benz.png');
  expect(logo('Merc')).toBe('mercedes-benz.png');
  expect(logo('Mercedes-AMG')).toBe('mercedes-benz.png');
  expect(logo('LAMBO')).toBe('lamborghini.png');
  expect(logo('VW')).toBe('volkswagen.png');
  expect(logo('Chevy')).toBe('chevrolet.png');
  expect(logo('Rolls Royce')).toBe('rolls-royce.png');
  expect(logo('Range Rover')).toBe('land-rover.png');
  expect(logo('Citroën')).toBe('citroen.png');
  expect(logo('Škoda')).toBe('skoda.png');
  expect(logo('  toyota  ')).toBe('toyota.png');
});

test('the most specific make wins', () => {
  expect(logo('Mercedes-Maybach')).toBe('maybach.png');
  expect(logo('Brabus')).toBe('brabus.png');
  expect(logo('Great Wall Motors')).toBe('great-wall.png');
});

test('with no make typed, the start of the name is used', () => {
  expect(logo('', 'Toyota Hilux GR Sport')).toBe('toyota.png');
  expect(logo('', 'Range Rover Autobiography')).toBe('land-rover.png');
  expect(logo('Others', 'Lexus LX 600')).toBe('lexus.png');
  // The make typed wins over the name.
  expect(logo('Mercedes-Benz', 'Mercedes-Maybach S 680')).toBe('mercedes-benz.png');
});

test('only whole words count', () => {
  expect(logo('Mercury')).toBeNull();
  expect(logo('Minibus Co')).toBeNull();
  expect(logo('', 'Smartly used Corolla')).toBeNull();
});

test('a make with no logo, or nothing at all, shows none', () => {
  expect(logo('Innoson')).toBeNull();
  expect(logo('', 'Innoson IVM G80')).toBeNull();
  expect(logo('')).toBeNull();
  expect(makeOf(null)).toBeNull();
  expect(makeOf({})).toBeNull();
});

test('every make listed has its logo file, and every logo file a make', () => {
  const dir = path.join(__dirname, '..', '..', 'public', 'brands');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => f.replace(/\.png$/, ''));
  expect([...MAKE_FILES].sort()).toEqual(files.sort());
  expect(new Set(MAKE_FILES).size).toBe(MAKE_FILES.length);
});

test('plain() folds case, accents and punctuation', () => {
  expect(plain('Mercedes-Benz')).toBe('mercedes benz');
  expect(plain('Citroën')).toBe('citroen');
  expect(plain('  Alfa   Romeo ')).toBe('alfa romeo');
});
