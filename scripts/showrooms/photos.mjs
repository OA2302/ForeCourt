/**
 * Finds real, freely licensed photos for every car in inventory.mjs on
 * Wikimedia Commons, and writes them to photos.json with the credit each
 * licence asks for. Nothing is downloaded here — seed.mjs does that — so
 * this can be re-run and re-checked as often as needed.
 *
 * Run:  node scripts/showrooms/photos.mjs          (writes photos.json + sheet.html)
 *
 * Two rules keep a listing believable:
 *  - every photo on a listing is the same physical car — the lead shot, then
 *    only more shots from the same photographer's series of it, never a red
 *    car and then a blue one;
 *  - no interiors, engines, badges, race cars, toys, police cars or concepts.
 */

import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOWROOMS } from './inventory.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'photos.json');
const UA = 'ForecourtSeed/1.0 (demo inventory photo finder)';

const NOT = new RegExp([
  'interior', 'innenraum', 'interieur', 'intérieur', 'cockpit', 'dashboard', 'armaturen', 'seat', 'sitz', 'steering', 'lenkrad',
  'engine', 'motorraum', 'moteur', 'motore', '\\bmotor\\b', 'badge', 'logo', 'emblem', 'wheel', 'felge', '\\brim\\b', 'tyre', 'tire',
  'detail', 'headlight', 'taillight', 'scheinwerfer', 'rückleuchte', 'heckleuchte', 'exhaust', 'auspuff', 'boot', 'trunk', 'kofferraum',
  'police', 'polizei', 'polizia', 'politie', 'carabinieri', 'taxi', 'ambulance', 'feuerwehr',
  'concept', 'prototype', 'prototyp', 'erlkönig', 'camouflage', 'sketch', 'render', 'drawing',
  // "\btoys?\b", not "toy" — that one quietly threw out every Toyota.
  'scale model', 'modell', 'lego', 'hot wheels', 'matchbox', 'diecast', 'die-cast', 'miniature', 'maßstab', '1:18', '1:43', '1:24', '\\btoys?\\b', 'spielzeug', 'replica', 'bburago', 'maisto',
  'crash', 'wreck', 'unfall', 'accident', 'burnt',
  'super trofeo', 'challenge', '\\bcup\\b', 'racing', 'race car', 'rennwagen', '\\bdtm\\b', 'gt3 r\\b', '\\bgte\\b', '\\bgt4\\b', 'imsa', '\\bwec\\b', 'le mans', 'rally',
  'limo(usine)?\\s?conversion', 'hearse', 'bestattung', 'armou?red', 'pick-?up conversion', 'snowplow', 'fcev', 'hydrogen',
  // Tuner specials and one-offs don't look like the car the listing describes.
  'brabus', 'mansory', 'novitec', 'liberty walk', 'keyvany', 'hamann', 'wide ?body', '4[x×]4²', '6[x×]6', 'squared', '\\bxx\\b',
].join('|'), 'i');

const OPEN_TOP = /spider|spyder|cabrio|convertible|roadster|volante|drophead|\bgts\b|\bgtc\b|targa/i;
const REAR = /\b(rear|back|heck|hinten|heckansicht|arrière)\b/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

const cache = new Map();
async function search(q) {
  if (cache.has(q)) return cache.get(q);
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search',
    gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '50',
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata',
    iiextmetadatafilter: 'LicenseShortName|Artist|LicenseUrl|UsageTerms', iiurlwidth: '1280',
  });
  // Commons rate-limits bursts; wait as long as it asks, then try again.
  let res;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { 'User-Agent': UA } });
    if (res.status !== 429) break;
    const wait = (Number(res.headers.get('retry-after')) || 20 * (attempt + 1)) * 1000;
    console.log(`  … rate-limited, waiting ${Math.round(wait / 1000)}s`);
    await sleep(wait);
  }
  if (!res.ok) throw new Error(`Commons ${res.status} for "${q}"`);
  const json = await res.json();
  const pages = Object.values(json.query?.pages || {}).sort((a, b) => a.index - b.index);
  const out = pages.map((p) => {
    const i = p.imageinfo?.[0] || {};
    const meta = i.extmetadata || {};
    return {
      title: p.title.replace(/^File:/, ''),
      page: i.descriptionurl,
      url: i.thumburl || i.url,
      width: i.width, height: i.height, mime: i.mime,
      artist: strip(meta.Artist?.value) || 'Unknown',
      license: meta.LicenseShortName?.value || '',
    };
  });
  cache.set(q, out);
  await sleep(2500);
  return out;
}

/**
 * One photographer's run of one car: "Lamborghini Urus S 1X7A6796" and
 * "…1X7A6798" belong together, as do "…front view dllu" and "…rear view
 * dllu". Frame numbers lose their last three digits (same session), and the
 * words that only say which side was photographed are dropped.
 */
const series = (c) => `${c.artist}|${c.title.toLowerCase()
  .replace(/\.\w+$/, '')
  .replace(/\b(front|rear|side|back|oblique|view|left|right|3\/4|three-quarter|heck|seite|vorne|hinten|frontansicht|heckansicht|seitenansicht|avant|arrière)\b/g, '')
  .replace(/\d{3}\b/g, '')
  .replace(/\(\d+\)|\b\d{1,2}\b/g, '')
  .replace(/[\s_,-]+/g, ' ').trim()}`;

function choose(car, found) {
  const must = new RegExp(car.must || car.q.split(' ').slice(1).join(' '), 'i');
  const openTop = car.body === 'Convertible' || OPEN_TOP.test(car.must || '');
  const ok = found.filter((c) => /jpe?g|webp/i.test(c.mime)
    && c.width >= 1400 && c.height >= 800
    && c.width / c.height >= 1.2 && c.width / c.height <= 2.4
    && must.test(c.title)
    && !NOT.test(c.title)
    && !(car.not && new RegExp(car.not, 'i').test(c.title))
    && (openTop || !OPEN_TOP.test(c.title))
    && c.license);

  // Group into runs of one car, in search order, and prefer runs with more
  // than one shot. `pick` skips whole runs, so the same model at two
  // showrooms is two different cars rather than the same car cropped twice.
  const runs = [];
  const at = new Map();
  for (const c of ok) {
    const k = series(c);
    if (!at.has(k)) { at.set(k, runs.length); runs.push([]); }
    runs[at.get(k)].push(c);
  }
  const rich = runs.filter((r) => r.length >= 2);
  const pool = rich.length > (car.pick || 0) ? rich : runs;
  const run = pool[Math.min(car.pick || 0, pool.length - 1)];
  // A listing leads with the front of the car, not its back.
  const ordered = run ? [...run.filter((c) => !REAR.test(c.title)), ...run.filter((c) => REAR.test(c.title))] : [];
  return ordered.slice(0, car.feat ? 3 : 2);
}

const previous = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const result = {};
const report = [];

for (const s of SHOWROOMS) {
  for (const car of s.cars) {
    const key = `${s.key}:${car.name}:${car.year}`;
    // A hand-checked choice (locked: true in photos.json) is kept as it is.
    if (previous[key]?.locked) { result[key] = previous[key]; continue; }
    const found = await search(car.q);
    const photos = choose(car, found);
    result[key] = { q: car.q, photos };
    report.push(`${photos.length ? '✓' : '✗'} ${key} — ${photos.length} photo(s)${photos[0] ? ` · ${photos[0].title}` : ''}`);
  }
}

writeFileSync(OUT, JSON.stringify(result, null, 2));

// A contact sheet to check every choice by eye.
const cells = Object.entries(result).map(([key, v]) => `
  <div class="car"><div class="k">${key}</div><div class="row">${v.photos.map((p) => `<img src="${p.url}" title="${p.title}">`).join('') || '<b>NO PHOTOS</b>'}</div></div>`).join('');
writeFileSync(join(HERE, 'sheet.html'), `<!doctype html><meta charset="utf-8"><style>
body{font:12px system-ui;margin:8px;background:#fff}.car{display:inline-block;width:32%;vertical-align:top;margin:0 0 10px}
.k{font-weight:700;margin-bottom:3px}.row{display:flex;gap:3px}img{width:32%;aspect-ratio:4/3;object-fit:cover}</style>${cells}`);

console.log(report.join('\n'));
console.log(`\n${report.filter((r) => r.startsWith('✓')).length}/${report.length} cars have photos → photos.json, sheet.html`);
