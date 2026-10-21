import { applySite, hostSlug, storeUrl, storeHref, storeLabel, addressParts, needsSite, mainHref } from './site';
import { parse } from './router';

// jsdom serves the tests from http://localhost, which is never a storefront
// subdomain; hostSlug takes the host as an argument for the cases that are.
afterEach(() => applySite({ domain: '', subdomains: false }));

describe('hostSlug', () => {
  test('a subdomain of the platform domain is that storefront', () => {
    expect(hostSlug('eko-crown-motors.forecourt.ng', 'forecourt.ng')).toBe('eko-crown-motors');
    expect(hostSlug('EKO.Forecourt.NG.', 'forecourt.ng')).toBe('eko');
  });

  test('the bare domain, www, reserved names and deeper hosts are not', () => {
    expect(hostSlug('forecourt.ng', 'forecourt.ng')).toBeNull();
    expect(hostSlug('www.forecourt.ng', 'forecourt.ng')).toBeNull();
    expect(hostSlug('app.forecourt.ng', 'forecourt.ng')).toBeNull();
    expect(hostSlug('a.b.forecourt.ng', 'forecourt.ng')).toBeNull();
    expect(hostSlug('-bad.forecourt.ng', 'forecourt.ng')).toBeNull();
  });

  test('another domain that merely ends the same way is not', () => {
    expect(hostSlug('eko.notforecourt.ng', 'forecourt.ng')).toBeNull();
    expect(hostSlug('forecourt.vercel.app', 'forecourt.ng')).toBeNull();
  });

  test('no domain saved means no storefront subdomains', () => {
    expect(hostSlug('eko.forecourt.ng', '')).toBeNull();
  });

  test('works for a domain under .com.ng', () => {
    expect(hostSlug('eko.forecourt.com.ng', 'forecourt.com.ng')).toBe('eko');
    expect(hostSlug('forecourt.com.ng', 'forecourt.com.ng')).toBeNull();
  });
});

describe('storefront links', () => {
  test('before a domain, /d/ links', () => {
    expect(storeHref('eko')).toBe('/d/eko');
    expect(storeHref('eko', 'abc')).toBe('/d/eko/car/abc');
    expect(storeUrl('eko', 'abc')).toBe('http://localhost/d/eko/car/abc');
    expect(storeLabel('eko')).toBe('/d/eko');
    expect(addressParts()).toEqual({ before: '/d/', after: '' });
  });

  test('a saved domain with the switch off changes nothing yet', () => {
    applySite({ domain: 'forecourt.ng', subdomains: false });
    expect(storeHref('eko')).toBe('/d/eko');
    expect(storeUrl('eko')).toBe('http://localhost/d/eko');
  });

  test('with the switch on, every link is the subdomain', () => {
    applySite({ domain: 'forecourt.ng', subdomains: true });
    expect(storeHref('eko')).toBe('https://eko.forecourt.ng');
    expect(storeUrl('eko', 'abc')).toBe('https://eko.forecourt.ng/car/abc');
    expect(storeLabel('eko')).toBe('eko.forecourt.ng');
    expect(addressParts()).toEqual({ before: '', after: '.forecourt.ng' });
  });

  test('the switch cannot be on without a domain', () => {
    applySite({ domain: '', subdomains: true });
    expect(storeHref('eko')).toBe('/d/eko');
  });

  test('platform pages stay paths on the platform itself', () => {
    applySite({ domain: 'forecourt.ng', subdomains: true });
    expect(mainHref('/dashboard')).toBe('/dashboard');
  });
});

describe('needsSite', () => {
  test('only a first visit to a host that could be a subdomain waits', () => {
    localStorage.clear();
    jest.isolateModules(() => {
      // eslint-disable-next-line global-require
      const fresh = require('./site');
      expect(fresh.needsSite('eko.forecourt.ng')).toBe(true);
      expect(fresh.needsSite('forecourt.ng')).toBe(false);
      expect(fresh.needsSite('forecourt.vercel.app')).toBe(false);
      expect(fresh.needsSite('localhost')).toBe(false);
      expect(fresh.needsSite('192.168.0.10')).toBe(false);
    });
  });

  test('once the setting is known, nobody waits', () => {
    applySite({ domain: 'forecourt.ng', subdomains: true });
    expect(needsSite('eko.forecourt.ng')).toBe(false);
  });
});

describe('router', () => {
  test('/d/ paths still route on the platform domain', () => {
    expect(parse('/d/eko')).toMatchObject({ name: 'store', slug: 'eko', car: null });
    expect(parse('/d/eko/car/abc')).toMatchObject({ name: 'store', slug: 'eko', car: 'abc' });
    expect(parse('/')).toMatchObject({ name: 'marketing' });
    expect(parse('/car/abc')).toMatchObject({ name: 'notfound' });
  });
});
