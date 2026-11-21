/**
 * Fills the demo showrooms from inventory.mjs, with the photos photos.mjs
 * found. Writes through each showroom's own account — the same row-level
 * rules a real dealer goes through — so nothing here needs a service key.
 *
 * Run:   node --env-file=.env scripts/showrooms/seed.mjs
 *        node --env-file=.env scripts/showrooms/seed.mjs --only=eko,marlowe
 *
 * Safe to re-run: a car already on a showroom (same name and year) is left
 * alone, and photos upload to fixed paths, so nothing is ever duplicated.
 * New showrooms need "Confirm email" off in Supabase Auth for their first
 * sign-up; existing ones just sign in.
 */

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOWROOMS, REVIEWED, PASSWORD, roundFor, conditionFor } from './inventory.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PHOTOS = JSON.parse(readFileSync(join(HERE, 'photos.json'), 'utf8'));
const URL = process.env.REACT_APP_SUPABASE_URL;
const KEY = process.env.REACT_APP_SUPABASE_ANON_KEY;
const UA = 'ForecourtSeed/1.0 (demo inventory photo import)';
if (!URL || !KEY) { console.error('Run with --env-file=.env'); process.exit(1); }

const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** A dropped connection shouldn't cost a car — try again a few times, waiting longer each time. */
async function retry(what, fn) {
  let last;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try { return await fn(); } catch (e) {
      last = e;
      if (!/fetch failed|terminated|ECONN|ETIMEDOUT|socket|network/i.test(String(e?.message || e))) throw e;
      const cause = e?.cause?.code || e?.cause?.message || '';
      console.log(`    … ${what} dropped${cause ? ` (${cause})` : ''}, retrying in ${5 * (attempt + 1)}s`);
      await sleep(5000 * (attempt + 1));
    }
  }
  throw new Error(`${what}: ${last?.message || last}`);
}

async function download(url) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (res.status !== 429) throw new Error(`download ${res.status}`);
    await sleep((Number(res.headers.get('retry-after')) || 15 * (attempt + 1)) * 1000);
  }
  throw new Error('download kept being rate-limited');
}

/** Sign in as the showroom's own account — creating it, and the showroom, the first time. */
async function open(s) {
  const sb = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  let { data, error } = await sb.auth.signInWithPassword({ email: s.email, password: PASSWORD });
  if (error && s.create) {
    const up = await sb.auth.signUp({ email: s.email, password: PASSWORD });
    if (up.error) throw new Error(`sign-up: ${up.error.message}`);
    if (!up.data.session) throw new Error('signed up but got no session — turn "Confirm email" off in Supabase Auth, then re-run');
    data = up.data;
    error = null;
  }
  if (error) throw new Error(`sign-in: ${error.message}`);

  const { data: m } = await sb.from('memberships').select('dealership_id').eq('user_id', data.user.id).maybeSingle();
  let id = m?.dealership_id;
  if (!id && s.create) {
    const { data: made, error: e } = await sb.rpc('create_dealership', { payload: s.create });
    if (e) throw new Error(`create_dealership: ${e.message}`);
    id = (Array.isArray(made) ? made[0] : made).id;
    console.log(`  ✓ opened /d/${s.create.slug}`);
  }
  if (!id) throw new Error('this account has no dealership');
  return { sb, id };
}

function row(s, car, dealershipId, currency, images, credit) {
  const round = roundFor(currency);
  const forSale = car.forSale !== false && car.price != null;
  const forRent = car.daily != null;
  const fleet = car.fleet ?? 1;
  const withCredit = (text) => [text, credit].filter(Boolean).join('\n\n');
  return {
    dealership_id: dealershipId,
    name: car.name, brand: car.brand, year: car.year, body_type: car.body,
    price: forSale ? car.price : null, was_price: forSale ? (car.was ?? null) : null,
    daily_rate: forRent ? car.daily : null,
    weekly_rate: forRent ? round(car.daily * 6) : null,
    monthly_rate: forRent ? round(car.daily * 22) : null,
    security_deposit: forRent ? (car.dep ?? null) : null,
    mileage_allowance: forRent ? s.rent.allowance : null,
    min_age: forRent ? (car.minAge ?? null) : null,
    insurance_included: forRent ? s.rent.insurance : null,
    rent_stock: forRent ? fleet : null,
    mileage: car.miles, fuel_type: car.fuel || 'Petrol', transmission: car.trans || 'Automatic', seats: car.seats,
    doors: ['Sports', 'Coupe', 'Convertible'].includes(car.body) ? 2 : car.body === 'Van' ? null : 4,
    engine: car.engine, colour: car.colour, owners: car.owners ?? null, condition: conditionFor(car, currency),
    service_history: car.cond === 'New' ? 'Delivery mileage only' : 'Full service history',
    warranty_months: forSale ? (car.warranty ?? null) : null,
    finance_available: forSale,
    for_sale: forSale, for_rent: forRent,
    stock: forSale ? (car.stock ?? 1) : fleet,
    high_demand: Boolean(car.hot), featured: Boolean(car.feat), status: 'listed',
    description: withCredit(car.about || car.hire),
    rent_description: forRent && car.hire && car.about ? withCredit(car.hire) : null,
    features: car.feats || [],
    images,
  };
}

/**
 * The car as its photos actually show it. A new colour also replaces the
 * old colour's name in the copy, unless the review rewrote the copy itself.
 */
function reviewed(car, change) {
  if (!change) return car;
  const swap = (text) => (text && change.colour && car.colour ? text.split(car.colour).join(change.colour) : text);
  return {
    ...car,
    ...change,
    about: change.about ?? swap(car.about),
    hire: change.hire ?? swap(car.hire),
  };
}

let added = 0;
let skipped = 0;
for (const s of SHOWROOMS) {
  if (only.length && !only.includes(s.key)) continue;
  console.log(`\n── ${s.create?.name || s.slug} ──`);
  let sb;
  let id;
  try { ({ sb, id } = await retry('sign-in', () => open(s))); } catch (e) { console.error(`  ✗ ${e.message}`); continue; }

  const { error: upErr } = await sb.from('dealerships').update(s.update).eq('id', id);
  console.log(upErr ? `  ⚠ settings not saved: ${upErr.message}` : '  ✓ settings, terms and socials saved');

  const { data: d } = await sb.from('dealerships').select('currency').eq('id', id).single();
  const { data: have } = await sb.from('vehicles').select('name, year').eq('dealership_id', id);
  const already = new Set((have || []).map((v) => `${v.name}|${v.year}`));

  for (const raw of s.cars) {
    // Keyed by the car as first written, so a reviewed year or name change
    // still finds its photos.
    const key = `${s.key}:${raw.name}:${raw.year}`;
    const car = reviewed(raw, REVIEWED[key]);
    if (already.has(`${car.name}|${car.year}`)) { skipped += 1; continue; }
    const shots = PHOTOS[key]?.photos || [];
    const images = [];
    for (const [i, p] of shots.entries()) {
      try {
        const file = await retry('download', () => download(p.url));
        const path = `${id}/seed/${slug(car.name)}-${car.year}-${i + 1}.jpg`;
        await retry('upload', async () => {
          const { error } = await sb.storage.from('photos').upload(path, file, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' });
          if (error) throw error;
        });
        images.push(sb.storage.from('photos').getPublicUrl(path).data.publicUrl);
        await sleep(300);
      } catch (e) { console.warn(`  ⚠ ${car.name}: photo ${i + 1} skipped (${e.message})`); }
    }
    const artists = [...new Set(shots.map((p) => p.artist))].join(', ');
    const licences = [...new Set(shots.map((p) => p.license))].join(', ');
    const credit = shots.length ? `Photos: ${artists} (${licences}), via Wikimedia Commons.` : '';

    // A car whose photos didn't all make it waits for the next run rather
    // than going up half-dressed.
    if (images.length < shots.length) { console.warn(`  ⚠ ${car.year} ${car.name} held back — re-run to finish it`); continue; }
    let tries = 0;
    const saved = await retry('insert', async () => {
      // An insert that landed but whose reply was lost must not be sent twice.
      if (tries++ > 0) {
        const { data: there } = await sb.from('vehicles').select('id')
          .eq('dealership_id', id).eq('name', car.name).eq('year', car.year).maybeSingle();
        if (there) return null;
      }
      const { error } = await sb.from('vehicles').insert(row(s, car, id, d?.currency || 'USD', images, credit));
      if (error && /fetch failed|terminated/i.test(error.message)) throw new Error(error.message);
      return error;
    }).catch((e) => e);
    if (saved) { console.warn(`  ⚠ ${car.year} ${car.name} not saved: ${saved.message}`); continue; }
    added += 1;
    console.log(`  + ${car.year} ${car.name} (${images.length} photo${images.length === 1 ? '' : 's'})`);
  }
  await sb.auth.signOut();
}

console.log(`\nDone — ${added} cars added, ${skipped} already there.`);
