/**
 * One-off seed: three real dealerships with real car data and real photos,
 * written straight to production Supabase so there is something worth
 * clicking through beyond the one test tenant.
 *
 * The car names, years, body types, seat counts and reference prices come
 * from CrownAuto's own CarsData.js (this project's predecessor) — the photos
 * are the exact same 50 files, already sitting in src/images/. Nothing here
 * is invented from nothing; it is real-shaped data run through this app's own
 * account and storage machinery, the same path an actual dealer would take.
 *
 * Run:   node --env-file=.env scripts/seed-production.mjs
 * Needs: REACT_APP_SUPABASE_URL / REACT_APP_SUPABASE_ANON_KEY in .env, and
 *        "Confirm email" turned OFF (Supabase → Authentication → Sign In /
 *        Providers → Email) — otherwise signUp() returns no session and each
 *        dealership is skipped with a clear warning, not a silent half-write.
 *
 * Idempotent-ish: re-running signs into an already-created account instead of
 * failing, but does not de-duplicate vehicles — delete the tenant from the
 * platform console first if you want a clean re-seed.
 */

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const IMAGES_DIR = join(__dirname, '..', 'src', 'images');

const URL = process.env.REACT_APP_SUPABASE_URL;
const ANON_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY;
if (!URL || !ANON_KEY) {
  console.error('Missing REACT_APP_SUPABASE_URL / REACT_APP_SUPABASE_ANON_KEY — run with --env-file=.env');
  process.exit(1);
}

const PASSWORD = 'Forecourt-Seed-2025!';

// ── Pricing helpers ──────────────────────────────────────────────────────
// A flat 8% off CrownAuto's reference MSRP for the "used" discount, then
// rounded to something a price tag would actually show.
const usedUsd = (msrp, step = 500) => Math.round((msrp * 0.92) / step) * step;
const ngnFrom = (msrp, step = 250_000) => Math.round((msrp * 0.92 * 1000) / step) * step;
const rate = (n) => Math.round(n); // daily rates are already hand-set below

/** Plausible odometer reading from the car's age — exotics are driven less. */
const mileageFor = (year, sporty) => {
  const age = Math.max(1, 2026 - year);
  return sporty ? age * 1400 + 600 : age * 6800 + 2800;
};

const img = (n) => join(IMAGES_DIR, `${n}.jpeg`);

// ── Description / feature copy, varied by shape rather than hand-written
// per car — thirty unique paragraphs was not a good use of either of our time,
// but a template that visibly repeats would undercut the point of using real
// car data. This lands in between. ─────────────────────────────────────────
const FEATURES = {
  electric: ['Fast charging', 'Regenerative braking', 'Over-the-air updates', 'Glass roof'],
  sporty: ['Launch control', 'Sport exhaust', 'Adaptive suspension', 'Carbon-ceramic brakes'],
  luxury: ['Massage seats', 'Adaptive cruise', 'Premium sound', 'Soft-close doors'],
  family: ['Apple CarPlay', 'Parking sensors', 'Lane assist', 'Heated seats'],
  truck: ['Tow package', 'Bed liner', 'Reversing camera', 'Off-road mode'],
};

const describe = (name, year, kind) => {
  const lines = {
    electric: `${year} ${name}, charged and ready — a daily driver with none of the fuel stops.`,
    sporty: `${year} ${name}. Bought to be driven, and it shows in the service book, not the paint.`,
    luxury: `A well-kept ${year} ${name} — the kind of car that makes the drive as good as the arrival.`,
    family: `${year} ${name} with a straightforward history and nothing to make excuses for.`,
    truck: `${year} ${name}, worked but not worn — ready for whatever the next owner needs it for.`,
  };
  return lines[kind] || lines.family;
};

// ── Dealership 1 — Marina Auto Traders (Lagos, NGN, sale only) ─────────────
const marina = {
  email: 'owner@marina-auto-traders.forecourt-seed.com',
  dealership: {
    slug: 'marina-auto-traders', name: 'Marina Auto Traders', tagline: 'Everyday cars, properly checked, priced to sell.',
    city: 'Lagos, Nigeria', email: 'sales@marinaautotraders.example', phone: '+234 701 200 3344',
    logo: '🚙', accent: '#b8860b', sells: true, rents: false, plan: 'growth',
  },
  extra: {
    currency: 'NGN',
    hero_eyebrow: 'Used car sales · Lagos Island',
    hero_blurb: 'Family cars, hatchbacks and SUVs bought locally and checked properly before they go back out. No card, no theatrics — just the price on the car.',
    highlights: ['Every car road-tested before listing', 'Part exchange valued the same day', '6 months warranty as standard'],
    about_title: 'Twelve years on the Marina',
    about_body: 'We buy most of what we sell from people upgrading, not from auction. That means fewer surprises for you and a straighter story on every car — who had it, how it was driven, what it needs next. Come and see one before you decide from a photo.',
    address: '14 Marina, Lagos Island, Lagos',
    hours: 'Mon–Sat 9–6 · Sun by appointment',
    sale_terms: 'Every car comes with a full inspection report, 6 months warranty and the paperwork sorted before you drive off.',
    finance_enabled: true, finance_apr: 18.5, finance_deposit_pct: 20, finance_terms: [12, 24, 36],
    accept_deposit: true, accept_full: false, deposit_pct: 10,
    reserve_hold_hours: 48, reserve_refundable: true, test_drives: true, part_exchange: true,
  },
  vehicles: [
    { id: 1, name: 'Audi A3', year: 2022, bodyType: 'Saloon', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 25000, featured: true },
    { id: 3, name: 'Chevrolet Cruze', year: 2021, bodyType: 'Saloon', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 22000 },
    { id: 6, name: 'Honda Civic', year: 2021, bodyType: 'Saloon', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 22000, highDemand: true },
    { id: 7, name: 'Hyundai Sonata', year: 2022, bodyType: 'Saloon', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 25000 },
    { id: 9, name: 'Lexus RX 350', year: 2021, bodyType: 'SUV', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 22000 },
    { id: 12, name: 'Toyota Camry', year: 2021, bodyType: 'Saloon', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 22000, featured: true },
    { id: 16, name: 'Mazda CX-5', year: 2022, bodyType: 'SUV', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 25000 },
    { id: 37, name: 'Honda CR-V', year: 2022, bodyType: 'SUV', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 35000 },
    { id: 44, name: 'Volkswagen Golf', year: 2023, bodyType: 'Compact', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 28000 },
    { id: 45, name: 'Toyota RAV4', year: 2021, bodyType: 'SUV', seats: 5, transmission: 'Automatic', fuelType: 'Hybrid', msrp: 34000, highDemand: true },
    { id: 46, name: 'Audi Q7', year: 2022, bodyType: 'SUV', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 58000 },
    { id: 47, name: 'BMW 3 Series', year: 2023, bodyType: 'Saloon', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 45000 },
  ].map((v) => ({
    ...v, brand: v.name.split(' ')[0], for_sale: true, for_rent: false,
    stock: 1 + Math.floor(Math.random() * 3),
    price: ngnFrom(v.msrp), was_price: null,
    mileage: mileageFor(v.year, false), condition: 'Used', warranty_months: 6, finance_available: true,
    description: describe(v.name, v.year, v.fuelType === 'Hybrid' ? 'electric' : 'family'),
    features: FEATURES.family,
    kind: 'family',
  })),
};

// ── Dealership 2 — Vertex Performance Garage (Miami, USD, sale + rent) ─────
const vertex = {
  email: 'owner@vertex-performance.forecourt-seed.com',
  dealership: {
    slug: 'vertex-performance-garage', name: 'Vertex Performance Garage', tagline: 'Specialist performance cars, for sale and for hire.',
    city: 'Miami, FL', email: 'desk@vertexperformance.example', phone: '+1 305 555 0142',
    logo: '🏎️', accent: '#c0392b', sells: true, rents: true, plan: 'scale',
  },
  extra: {
    currency: 'USD',
    hero_eyebrow: 'Performance cars · Miami, FL',
    hero_blurb: 'Every car here is for sale and for hire — buy outright, hire it by the day, or hire first and put the weekend toward the price if you decide to keep it.',
    highlights: ['Weekend hire credited against purchase', 'Every car dyno-checked before listing', 'Finance from 9.9% APR'],
    about_title: 'One fleet, sale or hire',
    about_body: 'Most performance cars get bought on a ten-minute test drive, or hired for one loud afternoon and never thought about again. We run one fleet that takes both seriously — hire the Huracan for a weekend and see how it actually lives with you, or buy it outright if you already know. Either way, a hire that turns into a purchase comes off the price.',
    address: '2100 Biscayne Blvd, Miami, FL 33137',
    hours: 'Tue–Sat 10–7 · Sunday by appointment',
    sale_terms: 'Every car comes with a 3-month drivetrain warranty and a full pre-purchase inspection report. Trade-ins considered.',
    rental_terms: 'Minimum age 25 for anything over 400hp. 150 miles per day included. Track use is not permitted without prior arrangement.',
    finance_enabled: true, finance_apr: 9.9, finance_deposit_pct: 15, finance_terms: [36, 48, 60],
    accept_deposit: true, accept_full: true, deposit_pct: 10,
    reserve_hold_hours: 72, reserve_refundable: true, test_drives: true, part_exchange: true,
    rental_deposit: 2500, rental_min_days: 2, rental_min_age: 25, rental_mileage: 150, rental_insurance: false,
    rental_excess: 5000, rental_fuel_policy: 'Full to full. It leaves brimmed and we ask for the same back.', rental_cancel_hours: 48,
  },
  vehicles: [
    { id: 21, name: 'Lamborghini Huracan', year: 2021, bodyType: 'Sports', seats: 2, transmission: 'Automatic', fuelType: 'Petrol', msrp: 350000, dailyRate: 1200, featured: true, highDemand: true },
    { id: 22, name: 'Ferrari 488 GTB', year: 2022, bodyType: 'Sports', seats: 2, transmission: 'Automatic', fuelType: 'Petrol', msrp: 280000 },
    { id: 23, name: 'Porsche 911', year: 2023, bodyType: 'Sports', seats: 4, transmission: 'Automatic', fuelType: 'Petrol', msrp: 270000, dailyRate: 650, featured: true },
    { id: 24, name: 'McLaren 720S', year: 2021, bodyType: 'Sports', seats: 2, transmission: 'Automatic', fuelType: 'Petrol', msrp: 350000 },
    { id: 26, name: 'Aston Martin Vantage', year: 2023, bodyType: 'Coupe', seats: 2, transmission: 'Automatic', fuelType: 'Petrol', msrp: 250000 },
    { id: 33, name: 'Chevrolet Corvette', year: 2021, bodyType: 'Sports', seats: 2, transmission: 'Automatic', fuelType: 'Petrol', msrp: 70000, dailyRate: 350 },
    { id: 34, name: 'Dodge Challenger', year: 2022, bodyType: 'Muscle', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', msrp: 45000 },
    { id: 40, name: 'Lamborghini Aventador', year: 2022, bodyType: 'Sports', seats: 2, transmission: 'Automatic', fuelType: 'Petrol', msrp: 450000, dailyRate: 1500, highDemand: true },
    { id: 5, name: 'Ford Mustang', year: 2023, bodyType: 'Muscle', seats: 4, transmission: 'Manual', fuelType: 'Petrol', msrp: 32000, dailyRate: 189, featured: true },
    { id: 32, name: 'Nissan 370Z', year: 2023, bodyType: 'Sports', seats: 2, transmission: 'Manual', fuelType: 'Petrol', msrp: 30000 },
  ].map((v) => ({
    ...v, brand: v.name.split(' ')[0], for_sale: true, for_rent: Boolean(v.dailyRate),
    stock: 1,
    price: usedUsd(v.msrp), was_price: null,
    dailyRate: v.dailyRate ?? null,
    weeklyRate: v.dailyRate ? rate(v.dailyRate * 6.2) : null,
    monthlyRate: v.dailyRate ? rate(v.dailyRate * 22) : null,
    securityDeposit: v.dailyRate ? Math.max(750, rate(v.dailyRate * 3.5)) : null,
    mileage: mileageFor(v.year, true), condition: 'Used', warranty_months: 3, finance_available: true,
    description: describe(v.name, v.year, 'sporty'),
    features: FEATURES.sporty,
    kind: 'sporty',
  })),
};

// ── Dealership 3 — Skyline Fleet Rentals (London, GBP, rent only) ─────────
const skyline = {
  email: 'owner@skyline-fleet-rentals.forecourt-seed.com',
  dealership: {
    slug: 'skyline-fleet-rentals', name: 'Skyline Fleet Rentals', tagline: 'Electric and premium hire, by the day — chauffeur cars included.',
    city: 'London, UK', email: 'bookings@skylinefleet.example', phone: '+44 20 7946 0958',
    logo: '🛞', accent: '#0d7377', sells: false, rents: true, plan: 'growth',
  },
  extra: {
    currency: 'GBP',
    hero_eyebrow: 'Premium car hire · London',
    hero_blurb: 'From a Tesla for the week to a Rolls-Royce Ghost for the wedding — a small fleet, kept properly, delivered where you need it.',
    highlights: ['Delivery across Greater London from £25', 'Insurance included on every booking', 'Free cancellation up to 24h before'],
    about_title: 'A fleet, not a forecourt',
    about_body: 'We do not sell cars — we run a small, well-kept fleet and hire it out by the day. Every car is serviced on our own schedule, not the last renter’s luck, and the price you see is the price you pay. No excess charges you find out about at drop-off.',
    address: '88 Wharf Road, London N1 7GR',
    hours: 'Desk open daily 8–20 · Delivery until 22:00',
    rental_terms: 'Minimum age 23. 150 miles per day included, £0.35 per mile after. Full-to-full fuel policy.',
    accept_deposit: true, accept_full: true, deposit_pct: 25,
    rental_deposit: 500, rental_min_days: 1, rental_min_age: 23, rental_mileage: 150, rental_insurance: true,
    rental_fuel_policy: 'Full to full — bring it back with what you left with.', rental_cancel_hours: 24,
  },
  vehicles: [
    { id: 14, name: 'Tesla Model 3', year: 2020, bodyType: 'Saloon', seats: 5, transmission: 'Automatic', fuelType: 'Electric', dailyRate: 69, featured: true, highDemand: true },
    { id: 43, name: 'Tesla Model X', year: 2022, bodyType: 'SUV', seats: 5, transmission: 'Automatic', fuelType: 'Electric', dailyRate: 119 },
    { id: 29, name: 'Land Rover Range Rover', year: 2023, bodyType: 'SUV', seats: 5, transmission: 'Automatic', fuelType: 'Diesel', dailyRate: 189, featured: true },
    { id: 28, name: 'Lexus LX 570', year: 2022, bodyType: 'SUV', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', dailyRate: 159 },
    { id: 27, name: 'Rolls-Royce Ghost', year: 2021, bodyType: 'Saloon', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', dailyRate: 649, highDemand: true },
    { id: 41, name: 'Maserati Ghibli', year: 2023, bodyType: 'Saloon', seats: 5, transmission: 'Automatic', fuelType: 'Petrol', dailyRate: 149 },
    { id: 17, name: 'Jeep Grand Cherokee', year: 2023, bodyType: 'SUV', seats: 4, transmission: 'Automatic', fuelType: 'Petrol', dailyRate: 69 },
    { id: 30, name: 'Toyota Land Cruiser', year: 2021, bodyType: 'SUV', seats: 5, transmission: 'Automatic', fuelType: 'Diesel', dailyRate: 99 },
  ].map((v) => ({
    ...v, brand: v.name.split(' ')[0], for_sale: false, for_rent: true,
    stock: 1 + Math.floor(Math.random() * 2),
    price: null, was_price: null,
    weeklyRate: rate(v.dailyRate * 6.2), monthlyRate: rate(v.dailyRate * 22),
    securityDeposit: v.name.includes('Rolls-Royce') ? 5000 : v.name.includes('Range Rover') ? 2500 : v.dailyRate > 100 ? 900 : 500,
    mileage: mileageFor(v.year, false), condition: 'Used', warranty_months: null, finance_available: false,
    description: describe(v.name, v.year, v.fuelType === 'Electric' ? 'electric' : 'luxury'),
    features: v.fuelType === 'Electric' ? FEATURES.electric : FEATURES.luxury,
    kind: v.fuelType === 'Electric' ? 'electric' : 'luxury',
  })),
};

const DEALERSHIPS = [marina, vertex, skyline];

// ── Run ──────────────────────────────────────────────────────────────────
async function seedOne(spec) {
  console.log(`\n── ${spec.dealership.name} ──────────────────────────`);
  const supabase = createClient(URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
    email: spec.email, password: PASSWORD,
  });
  if (signUpErr) { console.error(`  ✗ sign up failed: ${signUpErr.message}`); return; }

  let session = signUpData.session;
  if (!session) {
    // Account exists already (a re-run) — sign in instead of failing.
    const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
      email: spec.email, password: PASSWORD,
    });
    if (signInErr || !signInData.session) {
      console.error(`  ✗ no session after sign up, and sign-in also failed: ${signInErr?.message || 'unknown'}`);
      console.error('    → Check Authentication → Sign In / Providers → Email → "Confirm email" is OFF, then re-run.');
      return;
    }
    session = signInData.session;
    console.log('  · account already existed — signed in instead');
  }

  const { data: created, error: rpcErr } = await supabase.rpc('create_dealership', { payload: spec.dealership });
  if (rpcErr) { console.error(`  ✗ create_dealership failed: ${rpcErr.message}`); return; }
  const dealership = Array.isArray(created) ? created[0] : created;
  console.log(`  ✓ tenant created — /d/${dealership.slug}`);

  const { error: updateErr } = await supabase.from('dealerships').update(spec.extra).eq('id', dealership.id);
  if (updateErr) console.warn(`  ⚠ storefront copy/terms not fully saved: ${updateErr.message}`);
  else console.log('  ✓ storefront words, finance and hire terms saved');

  let photosDone = 0;
  let vehiclesDone = 0;
  for (const v of spec.vehicles) {
    const images = [];
    // The car's own photo as the cover, plus its mirror across the 50-set as
    // a second angle — real stock photography, reused the same way the local
    // demo seed already does.
    for (const n of [v.id, 51 - v.id]) {
      const objectPath = `${dealership.id}/${v.brand.toLowerCase()}-${v.name.replace(/\s+/g, '-').toLowerCase()}-${n}.jpg`;
      const file = readFileSync(img(n));
      const { error: upErr } = await supabase.storage.from('photos').upload(objectPath, file, {
        contentType: 'image/jpeg', upsert: true, cacheControl: '31536000',
      });
      if (upErr) { console.warn(`  ⚠ photo ${n} for ${v.name}: ${upErr.message}`); continue; }
      const { data: pub } = supabase.storage.from('photos').getPublicUrl(objectPath);
      images.push(pub.publicUrl);
      photosDone += 1;
    }

    const { error: insErr } = await supabase.from('vehicles').insert({
      dealership_id: dealership.id,
      name: v.name, brand: v.brand, year: v.year, body_type: v.bodyType,
      price: v.price, daily_rate: v.dailyRate ?? null,
      mileage: v.mileage, fuel_type: v.fuelType, transmission: v.transmission, seats: v.seats,
      stock: v.stock, high_demand: Boolean(v.highDemand), featured: Boolean(v.featured),
      description: v.description, features: v.features, images,
      for_sale: v.for_sale, for_rent: v.for_rent,
      was_price: v.was_price, condition: v.condition, warranty_months: v.warranty_months,
      finance_available: v.finance_available,
      weekly_rate: v.weeklyRate ?? null, monthly_rate: v.monthlyRate ?? null,
      security_deposit: v.securityDeposit ?? null,
    });
    if (insErr) { console.warn(`  ⚠ vehicle "${v.name}" not saved: ${insErr.message}`); continue; }
    vehiclesDone += 1;
  }
  console.log(`  ✓ ${vehiclesDone}/${spec.vehicles.length} vehicles, ${photosDone} photos uploaded`);

  await supabase.auth.signOut();
}

for (const spec of DEALERSHIPS) {
  // eslint-disable-next-line no-await-in-loop
  await seedOne(spec);
}

console.log('\nDone. Sign in as any of these from the home page (Sign in → email + password):\n');
for (const spec of DEALERSHIPS) console.log(`  ${spec.email}  /  ${PASSWORD}`);
console.log('\nStorefronts:');
for (const spec of DEALERSHIPS) console.log(`  /d/${spec.dealership.slug}  — ${spec.dealership.name}`);
