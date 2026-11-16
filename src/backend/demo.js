import { DEALERSHIPS, VEHICLES, ORDERS, BOOKINGS } from './seed';
import { brand } from '../lib/brand';
import { prepareDemoPhoto } from '../lib/image';
import { addDays, today } from '../lib/format';
// Safe to import: lib/payouts.js pulls in nothing, so this closes no loop
// back through the backend facade.
import { keyProblem } from '../lib/payouts';
import { planPrice, planCurrency } from '../lib/planPricing';
import { upgradeCredit as creditRule, planPeriod, usableCredit } from '../lib/upgrade';
import { moveDownBlocked, planRank } from '../lib/plans';
import { RENEW_WINDOW_DAYS } from '../lib/subscription';
import { PLANS } from './seed';

/**
 * Demo backend — localStorage-backed, same async surface as the Supabase
 * adapter. Lets the whole product run with no server, and changes you make in
 * the dealer dashboard survive a refresh.
 */

const KEY = 'forecourt.demo.v1';
const SESSION_KEY = 'forecourt.session.v1';
const delay = (ms = 110) => new Promise((r) => setTimeout(r, ms));
const clone = (v) => JSON.parse(JSON.stringify(v));
const uid = (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function fresh() {
  return {
    dealerships: clone(DEALERSHIPS),
    vehicles: clone(VEHICLES),
    orders: clone(ORDERS),
    bookings: clone(BOOKINGS),
    payments: [],
    profiles: {},
    saved: [],
    blocks: [],
    feedback: [],
    settings: { assistantEnabled: true },
  };
}

// Images come from webpack `require` and survive JSON round-trips as strings,
// so the store can be persisted wholesale.
let cache = null;

/**
 * Sixty days of made-up visitors for the demo showrooms: busier at weekends
 * and in the evening, the same every time so a screenshot can be repeated.
 * Demo mode only; the live database counts real people.
 */
function demoVisits(dealerships) {
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const out = [];
  const today = new Date(); today.setMinutes(0, 0, 0);
  dealerships.forEach((d, i) => {
    const size = [22, 14, 9, 6, 4][i % 5];
    for (let day = 59; day >= 0; day -= 1) {
      const weekend = [0, 6].includes(new Date(Date.now() - day * 86_400_000).getDay());
      for (const hour of [9, 12, 17, 20]) {
        const t = new Date(today.getTime() - day * 86_400_000);
        t.setHours(hour);
        if (t.getTime() > Date.now()) continue;
        const n = Math.round(size * (weekend ? 1.4 : 1) * (hour >= 17 ? 1.3 : 0.8) * (0.5 + rand()) / 4);
        if (n > 0) out.push({ dealershipId: d.id, hour: t.toISOString(), visitors: n });
      }
    }
  });
  return out;
}

function db() {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? JSON.parse(raw) : fresh();
  } catch {
    cache = fresh();
  }
  // A store saved by an older build predates these; fill them in rather than
  // making the customer reset their demo data.
  if (!Array.isArray(cache.payments)) cache.payments = [];
  if (!cache.profiles) cache.profiles = {};
  if (!Array.isArray(cache.saved)) cache.saved = [];
  if (!Array.isArray(cache.blocks)) cache.blocks = [];
  if (!Array.isArray(cache.feedback)) cache.feedback = [];
  if (!cache.planCards) cache.planCards = {};
  if (!Array.isArray(cache.renewals)) cache.renewals = [];
  if (!cache.transferAccounts) cache.transferAccounts = {};
  if (!cache.visitMarks) cache.visitMarks = {};
  if (!cache.waMarks) cache.waMarks = {};
  if (!Array.isArray(cache.waTaps)) cache.waTaps = [];
  if (!cache.assistantChats) cache.assistantChats = {};
  if (!Array.isArray(cache.visits)) cache.visits = demoVisits(cache.dealerships || []);
  // The seed showrooms had emoji for logos before they had real ones. A store
  // saved back then picks the logos up, unless the demo changed them since.
  const SEED_LOGOS = {
    dl_northgate: ['🏁', '/showrooms/northgate-motors.svg'],
    dl_verde: ['🌿', '/showrooms/verde-rentals.svg'],
    dl_apex: ['⚡', '/showrooms/apex-performance.svg'],
  };
  (cache.dealerships || []).forEach((d) => {
    const s = SEED_LOGOS[d.id];
    if (s && d.logo === s[0]) d.logo = s[1];
  });
  // Demo is local and free, so the assistant is simply on — the kill switch
  // exists for the real, per-message AI bill.
  if (!cache.settings) cache.settings = { assistantEnabled: true };
  // An account manager looking after the Scale showroom, so the demo can
  // show what a manager sees, and what Get help shows a Scale dealer.
  if (!cache.accountManagers) {
    cache.accountManagers = {
      dl_apex: { email: 'ada@forecourt.demo', name: 'Ada Obi', phone: '+234 801 234 5678' },
    };
  }
  // Kept from the first visit, not only from the first change, so the made-up
  // history and the seeded dates stay put across reloads.
  save();
  return cache;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* quota or private mode — the in-memory copy still works for this session */
  }
}

export function resetDemo() {
  cache = fresh();
  save();
  try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}

// ── Dealerships ────────────────────────────────────────────────────────────
export async function listDealerships() {
  await delay();
  return clone(db().dealerships);
}

export async function getDealership(idOrSlug) {
  await delay(60);
  const d = db().dealerships.find((x) => x.id === idOrSlug || x.slug === idOrSlug);
  return d ? clone(d) : null;
}

export async function createDealership(data) {
  await delay(320);
  const d = {
    id: uid('dl'),
    status: 'active',
    plan: 'free',
    logo: '🚘',
    accent: '#2451d6',
    modes: { sale: true, rent: false },
    createdAt: new Date().toISOString(),
    ...data,
  };
  // Mirrors new_dealership_for(): a paid plan picked at sign-up is 'unpaid',
  // with its storefront closed, until its first payment. No free month.
  d.planStatus = planPrice(d.plan) > 0 ? 'unpaid' : 'active';
  d.planRenewsAt = null;
  fitToPlan(d);   // keep_to_plan(): what the plan lacks is off, whatever was sent
  db().dealerships.push(d);
  save();
  return clone(d);
}

export async function updateDealership(id, patch) {
  await delay(160);
  const list = db().dealerships;
  const i = list.findIndex((x) => x.id === id);
  if (i === -1) throw new Error('Dealership not found');
  const before = list[i];

  // Mirrors the real database's trigger: only staff acting on a dealership
  // that is not their own counts as an administrative action worth logging.
  const me = getSession();
  if (me?.role === 'platform') {
    if (patch.status !== undefined && patch.status !== before.status) {
      logAction('dealership.status', before.slug, { from: before.status, to: patch.status });
    }
    if (patch.plan !== undefined && patch.plan !== before.plan) {
      logAction('dealership.plan', before.slug, { from: before.plan, to: patch.plan });
    }
  }

  const { staffPlanStatus, ...rest } = patch;
  list[i] = { ...before, ...rest, ...(staffPlanStatus ? { planStatus: staffPlanStatus } : {}) };
  fitToPlan(list[i]);   // keep_to_plan(), the same on every write
  save();
  return clone(list[i]);
}

export async function deleteDealership(id) {
  await delay(160);
  const d = db();
  d.dealerships = d.dealerships.filter((x) => x.id !== id);
  d.vehicles = d.vehicles.filter((v) => v.dealershipId !== id);
  d.orders = d.orders.filter((o) => o.dealershipId !== id);
  d.bookings = d.bookings.filter((b) => b.dealershipId !== id);
  save();
}

/** True when the slug is free (ignoring the dealership currently holding it). */
export async function slugAvailable(slug, exceptId) {
  await delay(60);
  return !db().dealerships.some((d) => d.slug === slug && d.id !== exceptId);
}

// ── Vehicles ───────────────────────────────────────────────────────────────
export async function listVehicles(dealershipId) {
  await delay();
  const all = db().vehicles;
  return clone(dealershipId ? all.filter((v) => v.dealershipId === dealershipId) : all);
}

export async function getVehicle(id) {
  await delay(60);
  const v = db().vehicles.find((x) => x.id === id);
  return v ? clone(v) : null;
}

export async function addVehicle(data) {
  await delay(280);
  const v = {
    id: uid('v'),
    stock: 1, highDemand: false, featured: false, status: 'listed',
    images: [], features: [],
    createdAt: new Date().toISOString(),
    ...data,
  };
  db().vehicles.unshift(v);
  save();
  return clone(v);
}

export async function updateVehicle(id, patch) {
  await delay(160);
  const list = db().vehicles;
  const i = list.findIndex((x) => x.id === id);
  if (i === -1) throw new Error('Vehicle not found');
  list[i] = { ...list[i], ...patch };
  save();
  return clone(list[i]);
}

export async function deleteVehicle(id) {
  await delay(160);
  const d = db();
  d.vehicles = d.vehicles.filter((v) => v.id !== id);
  save();
}

// ── Orders (sales) ─────────────────────────────────────────────────────────
export async function listOrders(dealershipId) {
  await delay();
  const all = db().orders;
  const rows = dealershipId ? all.filter((o) => o.dealershipId === dealershipId) : all;
  return clone(rows).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * Placing an order changes no availability — the dealer confirming it, or money
 * arriving, is what holds a car. See heldFor() below.
 */
export async function createOrder(data) {
  await delay(400);
  const d = db();
  const vehicle = d.vehicles.find((v) => v.id === data.vehicleId);
  if (!vehicle) throw new Error('Vehicle not found');

  const order = {
    id: uid('o'), status: 'pending', createdAt: new Date().toISOString(),
    customerId: getSession()?.userId || null, ...data,
  };
  d.orders.unshift(order);
  save();
  return clone(order);
}

export async function updateOrderStatus(id, status) {
  await delay(140);
  const list = db().orders;
  const i = list.findIndex((o) => o.id === id);
  if (i === -1) throw new Error('Order not found');
  list[i].status = status;
  save();
  return clone(list[i]);
}

// ── Bookings (rentals) ─────────────────────────────────────────────────────
export async function listBookings(dealershipId) {
  await delay();
  const all = db().bookings;
  const rows = dealershipId ? all.filter((b) => b.dealershipId === dealershipId) : all;
  return clone(rows).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function createBooking(data) {
  await delay(400);
  const d = db();
  const vehicle = d.vehicles.find((v) => v.id === data.vehicleId);
  if (!vehicle) throw new Error('Vehicle not found');

  // Someone may have taken these dates while the form was open.
  const taken = await rentalConflicts(data.vehicleId, data.from, data.to);
  if (taken >= Math.max(0, Number(vehicle.stock || 0))) throw new Error('UNAVAILABLE');

  const booking = {
    id: uid('b'), status: 'pending', createdAt: new Date().toISOString(),
    customerId: getSession()?.userId || null, ...data,
  };
  d.bookings.unshift(booking);
  save();
  return clone(booking);
}

export async function updateBookingStatus(id, status) {
  await delay(140);
  const list = db().bookings;
  const i = list.findIndex((b) => b.id === id);
  if (i === -1) throw new Error('Booking not found');
  list[i].status = status;
  save();
  return clone(list[i]);
}

export async function markRefundedOffline({ kind, subjectId }) {
  await delay(120);
  const list = kind === 'booking' ? db().bookings : db().orders;
  const i = list.findIndex((r) => r.id === subjectId);
  if (i === -1) throw new Error('Not found');
  list[i].paymentStatus = 'refunded';
  list[i].amountPaid = 0;
  save();
  return clone(list[i]);
}

export async function setDealerNote({ kind, subjectId, note }) {
  await delay(120);
  const list = kind === 'booking' ? db().bookings : db().orders;
  const i = list.findIndex((r) => r.id === subjectId);
  if (i === -1) throw new Error(`${kind === 'booking' ? 'Booking' : 'Order'} not found`);
  list[i].dealerNote = note || '';
  save();
  return clone(list[i]);
}

// ── Session ────────────────────────────────────────────────────────────────
// Demo mode has no passwords: signing in means picking which dealership you
// are operating as. The Supabase adapter swaps this for real auth.
export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
  return session;
}

export async function signInAsDealer(dealershipId, name) {
  await delay(200);
  const d = await getDealership(dealershipId);
  if (!d) throw new Error('Dealership not found');
  return setSession({ role: 'dealer', dealershipId: d.id, name: name || `${d.name} admin` });
}

export async function signInAsPlatform() {
  await delay(200);
  return setSession({ role: 'platform', name: `${brand()} staff` });
}

/**
 * Shopper sign-up. A dealer opening a storefront never reaches this in demo
 * mode — SignupModal calls createDealership()+signInAsDealer() directly, since
 * demo mode has no real account behind a tenant — so this is customer-only.
 * Passwords live in the demo profile store; nowhere near real security, but
 * demo mode already keeps everything in plain localStorage, so it is no
 * different a promise from anything else here.
 */
export async function signUp({ email, password, fullName }) {
  await delay(380);
  const addr = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) throw new Error('That email looks off');
  if (!password || password.length < 8) throw new Error('Password needs to be at least 8 characters');

  const d = db();
  if (Object.values(d.profiles).some((p) => p.email === addr)) {
    throw new Error('That email already has an account. Sign in instead.');
  }

  const profile = { userId: uid('cust'), email: addr, fullName: (fullName || '').trim(), phone: '', password };
  d.profiles[profile.userId] = profile;
  save();

  const session = setSession({
    role: 'customer', userId: profile.userId, email: addr, name: profile.fullName || addr,
  });
  return { confirmationRequired: false, session };
}

export async function signIn(email, password) {
  await delay(300);
  const addr = String(email || '').trim().toLowerCase();
  const profile = Object.values(db().profiles).find((p) => p.email === addr);
  if (!profile || profile.password !== password) {
    throw new Error('That email and password do not match.');
  }
  return setSession({
    role: 'customer', userId: profile.userId, email: addr, name: profile.fullName || addr,
  });
}

export async function resetPassword() {
  throw new Error('Demo mode sends no email. Sign in with the password you used to sign up, or use Reset in the top bar to start fresh.');
}

export async function signOut() {
  await delay(80);
  return setSession(null);
}

/**
 * A demo customer really is deletable — there is no dealership attached, no
 * admin-API call needed, just their own rows. Orders and bookings keep the
 * sale on record but lose the link back to them, matching what the real
 * backend does with customer_id -> null.
 */
export async function deleteAccount() {
  await delay(300);
  const me = getSession();
  if (!me?.userId) throw new Error('Sign in first.');
  const d = db();
  delete d.profiles[me.userId];
  d.saved = d.saved.filter((r) => r.userId !== me.userId);
  d.orders.forEach((o) => { if (o.customerId === me.userId) o.customerId = null; });
  d.bookings.forEach((b) => { if (b.customerId === me.userId) b.customerId = null; });
  save();
  setSession(null);
  return true;
}



// ── Availability ───────────────────────────────────────────────────────────
// Mirrors dealership_availability() and rental_conflicts() in schema.sql, so
// demo mode and Supabase agree on when a car is spoken for.
const isoDay = (d) => d.toISOString().slice(0, 10);
const plusDays = (iso, n) => {
  const d = new Date(iso);
  d.setDate(d.getDate() + n);
  return isoDay(d);
};

/** Units of a vehicle held by a confirmed or paid-for order. */
const heldFor = (vehicleId) => db().orders.filter((o) => (
  o.vehicleId === vehicleId
  && o.status !== 'cancelled'
  && (['confirmed', 'completed'].includes(o.status)
      || ['deposit_paid', 'paid'].includes(o.paymentStatus))
)).length;

export async function dealershipAvailability(dealershipId) {
  await delay(60);
  return Object.fromEntries(
    db().vehicles
      .filter((v) => v.dealershipId === dealershipId)
      .map((v) => [v.id, heldFor(v.id)])
  );
}

export async function rentalConflicts(vehicleId, from, to) {
  const d = db();
  const booked = d.bookings.filter((b) => (
    b.vehicleId === vehicleId
    && !['cancelled', 'returned'].includes(b.status)
    && (['confirmed', 'active'].includes(b.status)
        || ['deposit_paid', 'paid'].includes(b.paymentStatus))
    && b.from < to && b.to > from        // half-open: returned on the 5th, out again on the 5th
  )).length;

  const blocked = d.blocks.filter((k) => (
    k.vehicleId === vehicleId && k.from <= to && k.to >= from
  )).length;

  return booked + blocked;
}

export async function rentalBlockedDays(vehicleId) {
  const v = db().vehicles.find((x) => x.id === vehicleId);
  const units = Math.max(0, Number(v?.stock || 0));
  const start = isoDay(new Date());
  const days = [];

  for (let i = 0; i < 120; i += 1) {
    const day = plusDays(start, i);
    // eslint-disable-next-line no-await-in-loop
    if (units === 0 || (await rentalConflicts(vehicleId, day, plusDays(day, 1))) >= units) {
      days.push(day);
    }
  }
  return days;
}

// ── Blocked dates a dealer sets by hand ────────────────────────────────────
export async function listBlocks(vehicleId) {
  await delay(60);
  return clone(db().blocks.filter((k) => k.vehicleId === vehicleId))
    .sort((a, b) => a.from.localeCompare(b.from));
}

export async function addBlock({ vehicleId, from, to, reason }) {
  await delay(140);
  const block = { id: uid('blk'), vehicleId, from, to, reason: reason || '' };
  db().blocks.push(block);
  save();
  return clone(block);
}

export async function removeBlock(id) {
  await delay(120);
  const d = db();
  d.blocks = d.blocks.filter((k) => k.id !== id);
  save();
}

// ── Customers ──────────────────────────────────────────────────────────────
// signUp() and signIn() above are the customer account functions; nothing
// customer-specific left to add here beyond the profile and saved-vehicle
// stores below.

export async function getCustomerProfile() {
  const me = getSession();
  if (!me?.userId) return null;
  const p = db().profiles[me.userId];
  return p ? clone(p) : { userId: me.userId, email: me.email, fullName: '', phone: '' };
}

export async function saveCustomerProfile({ fullName, phone }) {
  await delay(160);
  const me = getSession();
  if (!me?.userId) throw new Error('Sign in first');
  const d = db();
  const next = { ...(d.profiles[me.userId] || { userId: me.userId, email: me.email }), fullName, phone };
  d.profiles[me.userId] = next;
  save();
  setSession({ ...me, name: fullName || me.email });
  return clone(next);
}

export async function myOrders() {
  await delay(90);
  const me = getSession();
  if (!me?.userId) return [];
  return clone(db().orders.filter((o) => o.customerId === me.userId));
}

export async function cancelMine({ kind, subjectId }) {
  await delay(160);
  const me = getSession();
  const list = kind === 'booking' ? db().bookings : db().orders;
  const i = list.findIndex((r) => r.id === subjectId && r.customerId === me?.userId);
  if (i === -1) throw new Error('Not yours to cancel.');
  const row = list[i];
  const startedAlready = kind === 'booking' && row.from && row.from <= isoDay(new Date());
  if (!['pending', 'confirmed'].includes(row.status) || startedAlready) {
    throw new Error('This one can no longer be cancelled here. Message the dealership.');
  }
  row.status = 'cancelled';
  save();
  return { cancelled: true };
}

export async function myBookings() {
  await delay(90);
  const me = getSession();
  if (!me?.userId) return [];
  return clone(db().bookings.filter((b) => b.customerId === me.userId));
}

// ── Saved vehicles ─────────────────────────────────────────────────────────
export async function listSavedVehicles() {
  const me = getSession();
  if (!me?.userId) return [];
  return db().saved.filter((r) => r.userId === me.userId).map((r) => r.vehicleId);
}

export async function saveVehicle(vehicleId) {
  const me = getSession();
  if (!me?.userId) throw new Error('Sign in to save vehicles');
  const d = db();
  if (!d.saved.some((r) => r.userId === me.userId && r.vehicleId === vehicleId)) {
    d.saved.push({ userId: me.userId, vehicleId });
    save();
  }
}

export async function unsaveVehicle(vehicleId) {
  const me = getSession();
  if (!me?.userId) return;
  const d = db();
  d.saved = d.saved.filter((r) => !(r.userId === me.userId && r.vehicleId === vehicleId));
  save();
}

// ── Brand assets ───────────────────────────────────────────────────────────
// No bucket to upload to, so the image is inlined as a data URL. Callers have
// already shrunk it (see lib/image.js), which keeps localStorage out of trouble.
export async function uploadLogo(dealershipId, file) {
  await delay(240);
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
  return dataUrl;
}

export async function removeLogo() { /* nothing to clean up in demo mode */ }

export async function uploadPhoto(dealershipId, file) {
  await delay(260);
  // Squeezed again on the way in: localStorage has about 5 MB for everything.
  const small = await prepareDemoPhoto(file);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(small);
  });
}

export async function removePhoto() { /* nothing to clean up in demo mode */ }

// ── Payments ───────────────────────────────────────────────────────────────
// Demo mode is permanently simulated: the same rows and statuses the Supabase
// adapter writes, so the screens cannot tell the difference.
export async function paymentsMode() {
  const set = db().settings;
  return {
    provider: 'simulated',
    planCurrency: 'USD',
    commission: Number(set.commissionPct) || 0,
    options: Array.isArray(set.paymentOptions) && set.paymentOptions.length
      ? set.paymentOptions
      : ['bank', 'paystack', 'stripe', 'flutterwave'],
  };
}

export async function platformBrand() {
  const set = db().settings;
  return {
    name: set.brandName || '', privacy: set.legalPrivacy || '', terms: set.legalTerms || '',
    prices: set.planPrices || null,
    currency: set.planCurrency || null,
    yearlyMonths: set.yearlyMonths ?? null,
    supportEmail: set.supportEmail || '',
    supportWhatsapp: set.supportWhatsapp || '',
    domain: set.storeDomain || '',
    subdomains: Boolean(set.storeDomain && set.storeSubdomains),
  };
}

/** Mirrors set_support_contact() in schema.sql. */
export async function setSupportContact(email, whatsapp) {
  await delay(140);
  const addr = String(email || '').trim().toLowerCase();
  const phone = String(whatsapp || '').trim();
  if (addr && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) throw new Error('That email address doesn\'t look right');
  if (phone && !/^[0-9]{8,15}$/.test(phone.replace(/\D/g, ''))) throw new Error('A WhatsApp number is 8 to 15 digits, with the country code');
  db().settings.supportEmail = addr;
  db().settings.supportWhatsapp = phone;
  save();
  return { email: addr, whatsapp: phone };
}

// ── Account managers (mirrors schema.sql) ──────────────────────────────────
export async function listAccountManagers() {
  await delay(60);
  return Object.entries(db().accountManagers || {}).map(([dealershipId, m]) => ({
    dealershipId, email: m.email, name: m.name || '', phone: m.phone || '', linked: true,
  }));
}

export async function setAccountManager({ dealershipId, email, name, phone }) {
  await delay(160);
  const addr = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) throw new Error('That email address doesn\'t look right');
  if (!db().dealerships.some((d) => d.id === dealershipId)) throw new Error('No such dealership');
  db().accountManagers[dealershipId] = { email: addr, name: String(name || '').trim(), phone: String(phone || '').trim() };
  save();
  return { linked: true };
}

export async function clearAccountManager(dealershipId) {
  await delay(120);
  delete db().accountManagers[dealershipId];
  save();
}

export async function myAccountManager() {
  await delay(60);
  const me = getSession();
  const m = me?.dealershipId && db().accountManagers?.[me.dealershipId];
  return m ? { name: m.name || '', email: m.email, phone: m.phone || '' } : null;
}

/** Demo has no passwords: this signs in as the demo's account manager. */
export async function signInAsManager() {
  await delay(200);
  const email = 'ada@forecourt.demo';
  const manages = Object.entries(db().accountManagers || {})
    .filter(([, m]) => m.email === email)
    .map(([id]) => db().dealerships.find((d) => d.id === id))
    .filter(Boolean)
    .map((d) => ({ id: d.id, name: d.name, slug: d.slug, plan: d.plan, logo: d.logo, accent: d.accent, city: d.city }));
  if (!manages.length) throw new Error('Nobody in the demo has an account manager. Assign one from the console first.');
  return setSession({ role: 'manager', userId: 'mgr_demo', email, name: 'Ada Obi (account manager)', manages });
}

export async function setCustomLimits(dealershipId, { photos, video }) {
  await delay(140);
  const n = photos == null || photos === '' ? null : Number(photos);
  if (n != null && !(n >= 1 && n <= 60)) throw new Error('Photos per car is between 1 and 60');
  const d = db().dealerships.find((x) => x.id === dealershipId);
  if (!d) throw new Error('No such dealership');
  d.customPhotoLimit = n;
  d.customVideoUploads = Boolean(video);
  save();
  return { photos: n, video: Boolean(video) };
}

/** Mirrors set_store_domain() in schema.sql. */
export async function setStoreDomain(domain, subdomains) {
  await delay(160);
  let clean = String(domain || '').trim().toLowerCase()
    .replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '').replace(/\.$/, '');
  if (clean && !/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(clean)) {
    throw new Error('That is not a domain name. It looks like forecourt.ng, without https:// or a path');
  }
  if (/(^|\.)(vercel\.app|supabase\.co|localhost)$/.test(clean)) {
    throw new Error('Use a domain you own. Vercel and Supabase addresses can\'t have storefront subdomains');
  }
  if (subdomains && !clean) throw new Error('Add the domain first, then turn subdomains on');
  if (!clean) clean = '';
  db().settings.storeDomain = clean;
  db().settings.storeSubdomains = Boolean(subdomains && clean);
  save();
  return { domain: clean, subdomains: Boolean(subdomains && clean) };
}

export async function setPlanPricing({ prices, currency, yearlyMonths }) {
  await delay(220);
  if (!(yearlyMonths >= 1 && yearlyMonths <= 12)) throw new Error('A year has to cost between 1 and 12 months');
  if (!/^[A-Za-z]{3}$/.test(String(currency || '').trim())) throw new Error('A currency is three letters, like NGN or USD');
  const clean = {};
  for (const plan of ['starter', 'growth', 'scale']) {
    const n = Number(prices?.[plan]);
    if (!Number.isFinite(n) || n < 0 || n !== Math.round(n)) {
      throw new Error(`The ${plan} price has to be a whole number, and not negative`);
    }
    clean[plan] = n;
  }
  const set = db().settings;
  set.planPrices = clean;
  set.planCurrency = String(currency).trim().toUpperCase();
  set.yearlyMonths = yearlyMonths;
  save();
  return { prices: clean, currency: set.planCurrency, yearlyMonths };
}

export async function cancelPlan() {
  await delay(300);
  const me = getSession();
  const d = db().dealerships.find((x) => x.id === me?.dealershipId);
  if (!d) throw new Error('You do not run a dealership');
  if (d.planStatus === 'cancelled') throw new Error('This subscription is already cancelled');
  if (d.planStatus === 'unpaid') throw new Error('There is nothing to cancel yet: this plan has not been paid for. Move to Free instead.');
  const last = Date.parse(d.planCancelledAt || '');
  if (last && last > Date.now() - 30 * 86_400_000) {
    throw new Error('Cancelling is once a month. The next time is '
      + new Date(last + 30 * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
  }
  d.planStatus = 'cancelled';
  d.planCancelledAt = new Date().toISOString();
  save();
  return clone(d);
}

export async function resumePlan() {
  await delay(260);
  const me = getSession();
  const d = db().dealerships.find((x) => x.id === me?.dealershipId);
  if (!d) throw new Error('You do not run a dealership');
  if (d.planStatus !== 'cancelled') return clone(d);
  if (d.planRenewsAt && Date.parse(d.planRenewsAt) < Date.now()) {
    throw new Error('That subscription has run out, so renewing it is a payment, not a switch');
  }
  d.planStatus = 'active';
  save();
  return clone(d);
}

export async function setBrandName(name) {
  const clean = String(name || '').trim();
  if (clean.length < 2 || clean.length > 40) throw new Error('A name is between 2 and 40 characters');
  db().settings.brandName = clean;
  save();
  return clean;
}

export async function setLegal({ privacy, terms }) {
  const set = db().settings;
  set.legalPrivacy = String(privacy || '').trim();
  set.legalTerms = String(terms || '').trim();
  save();
}

export async function setPaymentOptions(options) {
  const clean = options.filter((o) => ['bank', 'paystack', 'stripe', 'flutterwave'].includes(o));
  if (clean.length === 0) throw new Error('Leave at least one way for a dealership to get paid');
  db().settings.paymentOptions = clean;
  save();
  return clean;
}

export async function setPaymentsProvider() {
  throw new Error('Demo mode has no provider to connect. Configure Supabase first.');
}

export async function setCommission(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n) || n < 0 || n > 20) throw new Error('Commission must be between 0 and 20 percent');
  db().settings.commissionPct = Math.round(n * 100) / 100;
  save();
  return db().settings.commissionPct;
}

// ── How a dealership gets paid ─────────────────────────────────────────────
// Demo mode never talks to Paystack or Stripe: a short list of real Nigerian
// banks, a stand-in account name, and keys checked for shape only — enough to
// try the page, labelled as such on it. Nothing secret is ever kept here.
const DEMO_BANKS = [
  ['044', 'Access Bank'], ['058', 'Guaranty Trust Bank'], ['011', 'First Bank of Nigeria'],
  ['033', 'United Bank For Africa'], ['057', 'Zenith Bank'], ['070', 'Fidelity Bank'],
  ['232', 'Sterling Bank'], ['50515', 'Moniepoint MFB'], ['999992', 'OPay'], ['100004', 'PalmPay'],
].map(([code, name]) => ({ code, name }));

const payouts = () => { db().payouts = db().payouts || {}; return db().payouts; };

export async function getPayout(dealershipId) {
  await delay(120);
  return payouts()[dealershipId] || null;
}

export async function listPayoutBanks() { await delay(150); return DEMO_BANKS; }

export async function resolvePayoutAccount({ bankCode, accountNumber }) {
  await delay(400);
  if (!/^\d{10}$/.test(String(accountNumber || ''))) throw new Error('A Nigerian account number is 10 digits.');
  if (!DEMO_BANKS.some((b) => b.code === bankCode)) throw new Error('Pick your bank.');
  return 'DEMO ACCOUNT HOLDER';
}

export async function payIntoBank({ dealershipId, bankCode, accountNumber }) {
  const accountName = await resolvePayoutAccount({ bankCode, accountNumber });
  payouts()[dealershipId] = {
    method: 'bank', bankCode, bankName: DEMO_BANKS.find((b) => b.code === bankCode)?.name || '',
    accountLast4: String(accountNumber).slice(-4), accountName, keyHint: '', live: false, updatedAt: new Date().toISOString(),
  };
  save();
  return payouts()[dealershipId];
}

export async function saveOwnPaymentKeys({ dealershipId, provider, secretKey, webhookSecret }) {
  await delay(400);
  const key = String(secretKey || '').trim();
  // The same checks the browser already ran, so demo mode refuses what live
  // would refuse rather than accepting anything and looking wrong later.
  const problem = keyProblem(provider, key, webhookSecret);
  if (problem) throw new Error(problem);
  // Only the last four characters are kept, even here — never the key.
  payouts()[dealershipId] = {
    method: provider, bankCode: '', bankName: '', accountLast4: '', accountName: '',
    keyHint: key.slice(-4),
    live: provider === 'flutterwave' ? !/^FLWSECK_TEST/i.test(key) : key.includes('_live_'),
    updatedAt: new Date().toISOString(),
  };
  save();
  return payouts()[dealershipId];
}

// The demo has no provider to check a key with, so it keeps the shape and
// the last four characters and nothing else — enough to try the page.
export async function listPlatformKeys() {
  await delay(80);
  const set = db().settings;
  if (!set.platformKeys) set.platformKeys = {};
  return ['paystack', 'flutterwave'].map((provider) => set.platformKeys[provider]
    || { provider, source: null, hint: null, live: null, hasWebhook: false, updatedAt: null });
}

export async function savePlatformKeys({ provider, secretKey, webhookSecret }) {
  await delay(400);
  const problem = keyProblem(provider, secretKey, webhookSecret);
  if (problem) throw new Error(problem);
  const key = String(secretKey).trim();
  const set = db().settings;
  if (!set.platformKeys) set.platformKeys = {};
  set.platformKeys[provider] = {
    provider, source: 'console', hint: key.slice(-4),
    live: provider === 'flutterwave' ? !/^FLWSECK_TEST/i.test(key) : key.includes('_live_'),
    hasWebhook: Boolean(String(webhookSecret || '').trim()), updatedAt: new Date().toISOString(),
  };
  save();
  return listPlatformKeys();
}

export async function clearPlatformKeys(provider) {
  await delay(160);
  const set = db().settings;
  if (set.platformKeys) delete set.platformKeys[provider];
  save();
  return listPlatformKeys();
}

export async function clearPayout(dealershipId) {
  delete payouts()[dealershipId];
  save();
  return null;
}

export const payoutWebhookUrl = (dealershipId) => `https://your-project.supabase.co/functions/v1/payments?dealer=${dealershipId}`;

// ── Storefront assistant ───────────────────────────────────────────────────
// No AI here, and no pretending there is: a scripted responder that knows
// the basics from the local data, labelled as such in the widget, so the
// widget, the feedback card and the dashboard tab can all be tried offline.
export async function assistantEnabled() { return db().settings.assistantEnabled !== false; }

export async function setAssistantEnabled(on) {
  db().settings.assistantEnabled = Boolean(on);
  save();
  return Boolean(on);
}

const FEEDBACK_WORDS = /\b(complain|complaint|feedback|terrible|awful|rude|disappointed|great service|amazing|love|thank you|thanks|suggest)/i;

export async function askAssistant({ slug, message }) {
  await delay(500);
  const d = db().dealerships.find((x) => x.slug === slug);
  if (!d) throw Object.assign(new Error('No such storefront'), { code: 'not_found' });
  const text = String(message || '').toLowerCase();
  const reach = [d.phone && `call ${d.phone}`, d.email && `email ${d.email}`].filter(Boolean).join(' or ');
  const cars = db().vehicles.filter((v) => v.dealershipId === d.id);
  // Four letters or more, so "for" doesn't find a Ford.
  const named = cars.find((v) => text.split(/\W+/).some((w) => w.length > 3
    && `${v.name} ${v.brand}`.toLowerCase().includes(w)));

  let reply;
  let feedbackDraft = null;
  let offer = null;
  let shown = [];
  const wantsHire = /\b(hire|rent|book)\b/.test(text);
  if (FEEDBACK_WORDS.test(text)) {
    reply = `Thanks for telling us. I've drafted that for you to send to ${d.name}.`;
    const category = /complain|terrible|awful|rude|disappointed/i.test(text) ? 'complaint'
      : /suggest/i.test(text) ? 'suggestion' : 'praise';
    feedbackDraft = { category, text: String(message).slice(0, 300) };
  } else if (named && /test ?drive|test ?ride/.test(text) && named.forSale && d.testDrives !== false) {
    // Next Thursday at two, carried into the checkout's date-and-time field.
    const day = addDays(today(), ((4 - new Date().getDay() + 7) % 7) || 7);
    offer = { vehicleId: named.id, action: 'test_drive', from: null, to: null, driveAt: `${day}T14:00`, note: 'Asked the assistant for a test drive on Thursday afternoon.' };
    reply = `Happy to. I've pencilled in Thursday at 2pm for the ${named.year} ${named.name}. Tap Book the test drive below, and change the time there if you need to.`;
  } else if (named && wantsHire && named.forRent) {
    // The live assistant reads the calendar; the script just offers next
    // Friday to Monday, so the checkout card can be tried end to end.
    const from = addDays(today(), ((5 - new Date().getDay() + 7) % 7) || 7);
    const to = addDays(from, 3);
    offer = { vehicleId: named.id, action: 'rent', from, to };
    reply = `The ${named.year} ${named.name} is ${named.dailyRate.toLocaleString()} ${d.currency || 'USD'} a day. I've set it up for Friday to Monday. Tap Continue to checkout below, and change the dates there if you need to.`;
  } else if (named && /\b(reserve|deposit|buy)\b/.test(text) && named.forSale && (d.acceptDeposit || d.acceptFull)) {
    offer = { vehicleId: named.id, action: d.acceptDeposit ? 'reserve' : 'full', from: null, to: null };
    reply = `Good choice. Tap Continue to checkout below to ${d.acceptDeposit ? 'hold' : 'buy'} the ${named.year} ${named.name}.`;
  } else if (named) {
    const bits = [];
    if (named.price) bits.push(`${named.year} ${named.name} is ${named.price.toLocaleString()} ${d.currency || 'USD'} to buy`);
    if (named.dailyRate) bits.push(`${named.dailyRate.toLocaleString()} ${d.currency || 'USD'} a day to hire`);
    reply = `${bits.join(', and ')}. Tap the card for photos and the full details.`;
    shown = [named.id];
  } else if (/what can i|what do you have|show me|for sale|for hire|options/.test(text)) {
    const pool = cars.filter((v) => v.status === 'listed' && (wantsHire || /hire/.test(text) ? v.forRent : v.forSale));
    shown = pool.slice(0, 4).map((v) => v.id);
    reply = shown.length ? `Here are a few worth a look. Tap any of them for photos and the full listing.` : `Nothing listed that way right now, but ${reach}.`;
  } else if (/hour|open|close/.test(text)) {
    reply = d.hours ? `${d.name} is open ${d.hours}.` : `I don't have opening hours for ${d.name}, but ${reach}.`;
  } else if (/where|address|locat|find you/.test(text)) {
    reply = d.address ? `You'll find ${d.name} at ${d.address}.` : `${d.name} is in ${d.city}.`;
  } else if (/financ|monthly|apr/.test(text)) {
    reply = d.financeEnabled
      ? `Finance is available from ${d.financeApr}% APR. Every listing has a calculator you can play with.`
      : `${d.name} doesn't advertise finance online, but ${reach} to ask.`;
  } else {
    reply = `In demo mode I only know the basics. The live assistant would answer this from ${d.name}'s listings, so ${reach}.`;
  }
  const carsFor = shown.length ? (wantsHire || /hire/.test(text) ? 'rent' : 'sale') : null;
  const session = getSession();
  if (session) {
    // Saved per customer per storefront, as the live function saves it.
    const key = `${session.userId}:${slug}`;
    db().assistantChats[key] = [...(db().assistantChats[key] || []),
      { role: 'user', text: String(message || '') }, { role: 'model', text: reply, offer, cars: shown, carsFor }].slice(-60);
    save();
  }
  return { reply, sig: 'demo', feedbackDraft, offer, cars: shown, carsFor };
}

/** A signed-in demo customer's chat with one storefront; `adopt` is the one they had signed out. */
export async function assistantHistory({ slug, adopt = [] }) {
  await delay(150);
  const session = getSession();
  if (!session) return { messages: [], adopted: 0 };
  const key = `${session.userId}:${slug}`;
  const add = adopt.filter((m) => m.role === 'user' || m.role === 'model').map(({ role, text }) => ({ role, text }));
  db().assistantChats[key] = [...(db().assistantChats[key] || []), ...add].slice(-60);
  save();
  return { messages: db().assistantChats[key].map((m) => ({ ...m, sig: 'demo' })), adopted: add.length };
}

export async function clearAssistantChat({ slug }) {
  const session = getSession();
  if (session) { delete db().assistantChats[`${session.userId}:${slug}`]; save(); }
  return { cleared: true };
}

export async function sendFeedback({ slug, category, body, contact }) {
  await delay(300);
  const d = db().dealerships.find((x) => x.slug === slug);
  if (!d) throw new Error('No such storefront');
  const text = String(body || '').trim();
  if (!text) throw new Error('Write something to send');
  db().feedback.unshift({
    id: uid('fb'), dealershipId: d.id, customerId: getSession()?.userId || null,
    category: category || 'other', body: text.slice(0, 1000), contact: String(contact || '').slice(0, 200),
    status: 'new', createdAt: new Date().toISOString(),
  });
  save();
  return { sent: true };
}

export async function listFeedback(dealershipId) {
  await delay(80);
  return clone(db().feedback.filter((f) => f.dealershipId === dealershipId));
}

export async function markFeedback(id, status) {
  const f = db().feedback.find((x) => x.id === id);
  if (f) { f.status = status; save(); }
}

// ── What the assistant has been told ────────────────────────────────────────

const notes = () => { const d = db(); if (!Array.isArray(d.knowledge)) d.knowledge = []; return d.knowledge; };
const gaps = () => { const d = db(); if (!Array.isArray(d.gaps)) d.gaps = []; return d.gaps; };

export async function listKnowledge(dealershipId) {
  await delay(80);
  return clone(notes().filter((n) => n.dealershipId === dealershipId)
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)));
}

export async function saveKnowledge({ id, dealershipId, topic, body, enabled = true }) {
  await delay(160);
  const now = new Date().toISOString();
  const list = notes();
  if (id) {
    const n = list.find((x) => x.id === id);
    if (!n) throw new Error('That note is gone');
    Object.assign(n, { topic: topic.trim(), body: body.trim(), enabled, updatedAt: now });
    save();
    return clone(n);
  }
  const n = { id: uid('kn'), dealershipId, topic: topic.trim(), body: body.trim(), enabled, createdAt: now, updatedAt: now };
  list.unshift(n);
  save();
  return clone(n);
}

export async function deleteKnowledge(id) {
  await delay(140);
  const d = db();
  d.knowledge = notes().filter((n) => n.id !== id);
  save();
}

export async function listAssistantGaps(dealershipId) {
  await delay(80);
  return clone(gaps().filter((g) => g.dealershipId === dealershipId && !g.handled)
    .sort((a, b) => b.asks - a.asks || new Date(b.lastAt) - new Date(a.lastAt)));
}

export async function dismissGap(id) {
  await delay(120);
  const g = gaps().find((x) => x.id === id);
  if (g) { g.handled = true; save(); }
}

/** What the dealership's current paid period is owed on a move up, as upgrade_credit_for() works it out. */
function creditFor(dealer, toPlan) {
  if (!dealer) return 0;
  const last = db().payments.find((x) => x.reference === dealer.planReference);
  return creditRule({ dealership: dealer, lastPayment: last, toPlan, currency: planCurrency() });
}

export async function upgradeCredit(plan) {
  await delay(60);
  const me = getSession();
  return creditFor(db().dealerships.find((x) => x.id === me?.dealershipId), plan);
}

export async function startPayment({ kind, dealershipId, subjectId, amount, currency, email, detail }) {
  await delay(200);
  if (!(Number(amount) > 0)) throw new Error('A payment needs an amount');
  // Priced here the way start_payment() prices it: whatever the browser says
  // about a credit is replaced by what the rule works out.
  if (kind === 'plan') {
    const dealer = db().dealerships.find((x) => x.id === dealershipId);
    const blocked = dealer && moveDownBlocked(dealer, db().vehicles.filter((v) => v.dealershipId === dealer.id), PLANS[detail?.plan] || PLANS.free);
    if (blocked) throw new Error(blocked);
    // The plan already running opens for paying four days before it ends,
    // the same check start_payment() makes.
    const ends = Date.parse(dealer?.planRenewsAt || '');
    if (dealer && dealer.plan === detail?.plan && ['active', 'cancelled'].includes(dealer.planStatus || 'active')
        && ends > Date.now() + RENEW_WINDOW_DAYS * 86_400_000) {
      const fmt = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      throw new Error(`Your ${PLANS[dealer.plan]?.name || dealer.plan} plan is paid up to ${fmt(ends)}. Renewing opens on ${fmt(ends - RENEW_WINDOW_DAYS * 86_400_000)}.`);
    }
    const price = planPrice(detail?.plan, detail?.term || 'month');
    const credit = usableCredit(creditFor(dealer, detail?.plan), price);
    if (Number(amount) + credit < price) {
      throw new Error(`That is not the price of the ${detail?.plan} plan`);
    }
    detail = { ...detail, credit, credit_from: dealer?.plan ?? null, credit_ref: dealer?.planReference ?? null };
    delete detail.credit_void;
  }
  const payment = {
    id: uid('pay'), dealershipId, kind, subjectId, provider: 'simulated',
    reference: `FC-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
    amount: Number(amount), currency: currency || 'USD', status: 'pending',
    email: email || '', detail: detail || {}, createdAt: new Date().toISOString(), settledAt: null,
  };
  db().payments.unshift(payment);
  save();
  return clone(payment);
}

/** What the plan does not include is switched off: fit_to_plan() in schema.sql. */
function fitToPlan(dealer) {
  const r = planRank(dealer.plan);
  if (r < 2) {
    if (dealer.modes?.rent) dealer.modes = { sale: true, rent: false };
    dealer.financeEnabled = false;
  }
  if (r < 1) { dealer.acceptDeposit = false; dealer.acceptFull = false; }
}

/** One settled payment moving its order, hire or plan along: apply_payment(). */
function applyPayment(store, p) {
  const onRow = (row, owed) => {
    row.amountPaid = Number(row.amountPaid || 0) + p.amount;
    // Paid once the whole price has arrived, a deposit otherwise, whatever
    // the payment was started as.
    row.paymentStatus = row.amountPaid + 0.5 >= owed ? 'paid' : 'deposit_paid';
    row.paymentRef = p.reference;
    row.paymentProvider = p.provider;
    if (row.status === 'pending') row.status = 'confirmed';
  };
  if (p.kind === 'order') { const o = store.orders.find((x) => x.id === p.subjectId); if (o) onRow(o, Number(o.amount)); }
  if (p.kind === 'booking') { const b = store.bookings.find((x) => x.id === p.subjectId); if (b) onRow(b, Number(b.total)); }
  if (p.kind === 'plan') {
    const dealer = store.dealerships.find((x) => x.id === p.dealershipId);
    // Through the same rule as the database: a paid upgrade starts today,
    // anything else adds on to what is left, and a credit that was already
    // spent buys only the days its money covers.
    const bought = dealer && p.detail?.plan
      ? planPeriod({ dealership: dealer, payment: p, price: planPrice(p.detail.plan, p.detail.term || 'month') })
      : null;
    if (bought) {
      if (bought.voided) p.detail = { ...p.detail, credit_void: true };
      dealer.plan = p.detail.plan;
      dealer.planStatus = 'active';
      dealer.planRenewsAt = new Date(bought.from + bought.days * 86_400_000).toISOString();
      dealer.planReference = p.reference;
      fitToPlan(dealer);
    }
  }
}

export async function settlePayment(reference, card = null) {
  await delay(700);                                   // the wait a card takes
  const d = db();
  const p = d.payments.find((x) => x.reference === reference && x.status === 'pending');
  if (!p) throw new Error('No pending payment with that reference');
  p.status = 'paid';
  p.settledAt = new Date().toISOString();
  applyPayment(d, p);
  // A test card to renew the plan on: what to show of it, and nothing else.
  if (card && p.kind === 'plan' && p.dealershipId) {
    d.planCards[p.dealershipId] = {
      provider: 'simulated', brand: String(card.brand || 'Card').slice(0, 20),
      last4: String(card.last4 || '').replace(/\D/g, '').slice(-4),
      expMonth: Number(card.exp_month) || null, expYear: Number(card.exp_year) || null,
      savedAt: new Date().toISOString(),
    };
  }
  save();
  return clone(p);
}

/** The refund half — matches settlePayment's shape, in reverse. */
export async function refundPayment({ kind, subjectId }) {
  await delay(500);
  const d = db();
  const payment = d.payments.find((x) => x.kind === kind && x.subjectId === subjectId && x.status === 'paid' && x.provider !== 'transfer');
  if (!payment) throw new Error('No settled card payment found to refund.');
  payment.status = 'refunded';
  payment.refundedAt = new Date().toISOString();

  const table = kind === 'order' ? d.orders : kind === 'booking' ? d.bookings : null;
  const row = table?.find((x) => x.id === subjectId);
  if (row) {
    // Take off what went back, not everything, the same as refund_payment().
    const left = Math.max(0, Number(row.amountPaid || 0) - Number(payment.amount));
    const owed = Number(kind === 'order' ? row.amount : row.total) || 0;
    row.amountPaid = left;
    row.paymentStatus = left > 0 && left + 0.5 >= owed ? 'paid' : left > 0.5 ? 'deposit_paid' : 'refunded';
  }

  save();
  return { refunded: true };
}

/** Demo mode has no mail server to hand this to — nothing to do here. */
export async function notify() { /* no-op */ }

export async function checkoutUrl() {
  throw new Error('Demo mode has no hosted checkout. Payments are simulated in the app.');
}

// Live-only: the payment sheet runs its own test-mode screens in demo mode,
// so these are never reached there. They say so if they ever are.
export async function inlineCheckout() {
  throw new Error('Demo mode has no card popup. Payments are simulated in the app.');
}
export async function startTransfer() {
  throw new Error('Demo mode has no real transfer account. Payments are simulated in the app.');
}
export async function paymentState(reference) {
  const p = await getPayment(reference);
  return { status: p?.status || 'pending', reference };
}

/** Test mode takes either, the way Paystack would for a naira payment. */
export async function paymentMethods() {
  await delay(60);
  return { card: true, transfer: true, provider: 'simulated', max: null };
}

// ── Renewing a plan by itself ──────────────────────────────────────────────
const myDealer = () => {
  const s = getSession();
  return db().dealerships.find((x) => x.id === s?.dealershipId) || null;
};

export async function planCard(dealershipId) {
  await delay(60);
  const c = db().planCards[dealershipId];
  return c ? clone(c) : null;
}

export async function removePlanCard() {
  await delay(160);
  const d = myDealer();
  if (!d) throw new Error('You do not run a dealership');
  delete db().planCards[d.id];
  save();
}

export async function listRenewals(dealershipId = null, limit = 50) {
  await delay(60);
  return clone(db().renewals.filter((r) => !dealershipId || r.dealershipId === dealershipId).slice(0, limit));
}

/**
 * The daily run, on demand: plan_renewals_due() and the payments function's
 * renewOne() in one. A test card ending 0002 is declined, the number every
 * provider uses for "declined", which is how a failed renewal can be tried.
 */
export async function runRenewalsNow() {
  await delay(500);
  if (getSession()?.role !== 'platform') throw new Error('Only platform staff can run renewals.');
  const store = db();
  const now = Date.now();
  const tally = { tried: 0 };
  for (const d of store.dealerships) {
    const card = store.planCards[d.id];
    const ends = Date.parse(d.planRenewsAt || '');
    if (!card || d.status !== 'active' || d.planStatus === 'cancelled' || planPrice(d.plan) <= 0 || !ends) continue;
    if (!(ends < now + 86_400_000 && ends > now - 14 * 86_400_000)) continue;
    const periodEnds = d.planRenewsAt;
    if (store.renewals.some((r) => r.dealershipId === d.id && r.periodEnds === periodEnds && Date.parse(r.attemptedAt) > now - 20 * 3_600_000)) continue;

    tally.tried += 1;
    const last = store.payments.find((x) => x.reference === d.planReference);
    const term = last?.detail?.term === 'year' ? 'year' : 'month';
    const amount = planPrice(d.plan, term);
    const payment = {
      id: uid('pay'), dealershipId: d.id, kind: 'plan', subjectId: null, provider: 'simulated',
      reference: `FC-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
      amount, currency: planCurrency(), status: 'pending', email: d.email || '',
      detail: { plan: d.plan, term, auto: true, dealership: d.name }, createdAt: new Date().toISOString(), settledAt: null,
    };
    store.payments.unshift(payment);
    let outcome = 'paid';
    let message = '';
    if (card.last4 === '0002') {
      payment.status = 'failed';
      outcome = 'declined';
      message = 'Your card was declined (test card ending 0002).';
    } else {
      payment.status = 'paid';
      payment.settledAt = new Date().toISOString();
      applyPayment(store, payment);
    }
    store.renewals.unshift({
      id: uid('rn'), dealershipId: d.id, periodEnds, attemptedAt: new Date().toISOString(),
      outcome, message, reference: payment.reference, amount, currency: payment.currency,
    });
    tally[outcome] = (tally[outcome] || 0) + 1;
  }
  save();
  return tally;
}

export async function switchToFree() {
  await delay(260);
  const d = myDealer();
  if (!d) throw new Error('You do not run a dealership');
  const blocked = moveDownBlocked(d, db().vehicles.filter((v) => v.dealershipId === d.id), PLANS.free);
  if (blocked) throw new Error(blocked);
  d.plan = 'free';
  d.planStatus = 'active';
  d.planRenewsAt = null;
  fitToPlan(d);
  delete db().planCards[d.id];
  save();
  return clone(d);
}

// ── Direct bank transfers ──────────────────────────────────────────────────
export async function transferAccount(dealershipId) {
  await delay(80);
  const a = db().transferAccounts[dealershipId];
  return a ? clone(a) : null;
}

export async function saveTransferAccount({ dealershipId, bankCode, bankName, accountNumber, accountName, enabled }) {
  await delay(400);
  const number = String(accountNumber || '').replace(/\s+/g, '');
  if (!/^\d{6,20}$/.test(number)) throw new Error('That account number looks wrong. Digits only.');
  const bank = DEMO_BANKS.find((b) => b.code === bankCode);
  // Demo mode "checks with the bank" the way the live function does through
  // Paystack: a known bank gives back a name, and that counts as confirmed.
  const verified = Boolean(bank);
  const row = {
    bankName: bank?.name || String(bankName || '').trim(), bankCode: bank?.code || '',
    accountNumber: number, accountName: verified ? 'DEMO ACCOUNT HOLDER' : String(accountName || '').trim(),
    verified, enabled: enabled !== false, updatedAt: new Date().toISOString(),
  };
  if (!row.bankName) throw new Error('Which bank is it with?');
  if (!row.accountName) throw new Error('What name is the account in?');
  db().transferAccounts[dealershipId] = row;
  save();
  return clone(row);
}

export async function clearTransferAccount(dealershipId) {
  await delay(160);
  delete db().transferAccounts[dealershipId];
  save();
  return null;
}

const openRow = (kind, subjectId) => {
  const rows = kind === 'order' ? db().orders : kind === 'booking' ? db().bookings : [];
  return rows.find((r) => r.id === subjectId) || null;
};

export async function transferDetailsFor(kind, subjectId) {
  await delay(120);
  const me = getSession();
  const row = openRow(kind, subjectId);
  if (!me?.userId || !row || row.customerId !== me.userId) return null;
  if (!['pending', 'confirmed'].includes(row.status) || row.paymentStatus === 'paid') return null;
  const a = db().transferAccounts[row.dealershipId];
  if (!a?.enabled) return null;
  return { bankName: a.bankName, accountNumber: a.accountNumber, accountName: a.accountName, verified: a.verified, reference: row.id.toUpperCase().slice(-8) };
}

export async function markTransferSent(kind, subjectId) {
  await delay(200);
  const me = getSession();
  const row = openRow(kind, subjectId);
  if (!me?.userId || !row || row.customerId !== me.userId || !['pending', 'confirmed'].includes(row.status) || row.paymentStatus === 'paid') {
    throw new Error('That is not an open order of yours');
  }
  row.transferSentAt = new Date().toISOString();
  save();
  return row.transferSentAt;
}

export async function recordTransfer(kind, subjectId, amount) {
  await delay(300);
  const me = getSession();
  const row = openRow(kind, subjectId);
  if (!row) throw new Error('No open order or booking with that id');
  if (!(me?.role === 'platform' || me?.dealershipId === row.dealershipId)) {
    throw new Error('Only the dealership that took this can record its payments');
  }
  const value = Number(amount);
  if (!(value > 0)) throw new Error('How much arrived?');
  const owed = (kind === 'order' ? Number(row.amount) : Number(row.total) + Number(row.depositDue || 0)) - Number(row.amountPaid || 0);
  if (value > owed + 0.5) throw new Error(`That is more than the ${row.currency} ${Math.round(owed).toLocaleString('en-US')} still owed`);
  const store = db();
  const payment = {
    id: uid('pay'), dealershipId: row.dealershipId, kind, subjectId, provider: 'transfer',
    reference: `TR-${Math.random().toString(36).slice(2, 12).toUpperCase()}`,
    amount: value, currency: row.currency, status: 'paid', email: row.customerEmail || '',
    detail: { method: 'direct' }, createdAt: new Date().toISOString(), settledAt: new Date().toISOString(),
  };
  store.payments.unshift(payment);
  applyPayment(store, payment);
  row.transferSentAt = null;
  save();
  return clone(payment);
}

// ── Storefront visitors ────────────────────────────────────────────────────
/** One visitor per browser per day, and never the dealership's own team. */
export async function recordVisit(dealershipId) {
  const me = getSession();
  if (!dealershipId || me?.dealershipId === dealershipId || me?.role === 'platform') return;
  const store = db();
  const mark = `${dealershipId}:${new Date().toISOString().slice(0, 10)}`;
  if (store.visitMarks[mark]) return;
  store.visitMarks[mark] = true;
  const hour = new Date(); hour.setMinutes(0, 0, 0);
  const at = hour.toISOString();
  const row = store.visits.find((v) => v.dealershipId === dealershipId && v.hour === at);
  if (row) row.visitors += 1;
  else store.visits.push({ dealershipId, hour: at, visitors: 1 });
  save();
}

/** One chat per browser per car per day, never the dealership's own team: record_whatsapp_tap(). */
export async function recordWhatsappTap(vehicleId) {
  const me = getSession();
  const store = db();
  const v = store.vehicles.find((x) => x.id === vehicleId);
  if (!v || me?.dealershipId === v.dealershipId || me?.role === 'platform') return;
  const day = new Date().toISOString().slice(0, 10);
  const mark = `${vehicleId}:${day}`;
  if (store.waMarks[mark]) return;
  store.waMarks[mark] = true;
  const row = store.waTaps.find((t) => t.vehicleId === vehicleId && t.day === day);
  if (row) row.taps += 1;
  else store.waTaps.push({ dealershipId: v.dealershipId, vehicleId, day, taps: 1 });
  save();
}

export async function listWhatsappTaps(dealershipId, sinceIso) {
  await delay(60);
  const since = String(sinceIso).slice(0, 10);
  return clone(db().waTaps.filter((t) => t.dealershipId === dealershipId && t.day >= since));
}

export async function videoUploadsEnabled() { return db().settings.videoUploads === true; }

export async function setVideoUploads(on) {
  db().settings.videoUploads = Boolean(on);
  save();
  return Boolean(on);
}

export async function listVisits(sinceIso, dealershipId = null) {
  await delay(60);
  const since = Date.parse(sinceIso);
  return clone(db().visits.filter((v) => Date.parse(v.hour) >= since && (!dealershipId || v.dealershipId === dealershipId)));
}

export async function verifyPayment(reference) {
  const p = db().payments.find((x) => x.reference === reference);
  return { status: p?.status || 'unknown', reference };
}

export async function getPayment(reference) {
  await delay(60);
  const p = db().payments.find((x) => x.reference === reference);
  return p ? clone(p) : null;
}

/** Demo mode only ever has test money: every payment is simulated. */
export async function platformMoney() {
  await delay(40);
  return db().dealerships.map((d) => ({
    dealershipId: d.id, currency: d.currency || 'USD', realPaid: 0,
    testPaid: db().payments.filter((p) => p.dealershipId === d.id && p.status === 'paid' && p.kind !== 'plan')
      .reduce((s, p) => s + Number(p.amount || 0), 0),
    realPlan: false, isDemo: Boolean(d.isDemo),
  }));
}

/** Demo mode has no real sign-ups: the console's accounts list is the live database's. */
export async function listAccounts() {
  await delay(60);
  return [];
}

/** The receipt a hosted checkout's return page shows, as the live database builds it. */
export async function paymentReceipt(reference) {
  await delay(60);
  const p = db().payments.find((x) => x.reference === reference);
  if (!p) return null;
  const d = db().dealerships.find((x) => x.id === p.dealershipId);
  const row = p.kind === 'order' ? db().orders.find((o) => o.id === p.subjectId)
    : p.kind === 'booking' ? db().bookings.find((b) => b.id === p.subjectId) : null;
  return {
    reference: p.reference, status: p.status, kind: p.kind, amount: Number(p.amount || 0), currency: p.currency,
    createdAt: p.createdAt, settledAt: p.settledAt || null, refundedAt: p.refundedAt || null,
    method: p.detail?.method || '', intent: p.detail?.intent || '', item: row?.vehicleName || p.detail?.vehicle || '',
    plan: p.detail?.plan || '', term: p.detail?.term || '', startsOn: row?.from || null, endsOn: row?.to || null,
    dealershipName: d?.name || '', dealershipSlug: d?.slug || '',
    totalPrice: row ? Number(p.kind === 'order' ? row.amount : Number(row.total || 0) + Number(row.depositDue || 0)) : null,
    paidSoFar: row ? Number(row.amountPaid || 0) : null,
    testMode: true,
    successMessage: p.kind !== 'plan' ? (d?.successMessage || '') : '',
  };
}

export async function listPayments(dealershipId) {
  await delay(80);
  const rows = db().payments;
  return clone(dealershipId ? rows.filter((p) => p.dealershipId === dealershipId) : rows);
}

// ── Auth links ─────────────────────────────────────────────────────────────
export async function completeAuthCallback() { return getSession(); }
/**
 * Works for a customer session (their password lives in the profile store
 * this same file keeps). Dealer and platform demo sessions never had a
 * password to begin with — signing in there means picking a dashboard, not
 * authenticating — so changing one is a clear error rather than a silent
 * no-op.
 */
export async function updatePassword(password) {
  await delay(200);
  if (!password || password.length < 8) throw new Error('At least 8 characters.');
  const me = getSession();
  const profile = me?.userId && db().profiles[me.userId];
  if (!profile) {
    throw new Error('This account has no password to change. Demo staff accounts sign in by picking a dashboard.');
  }
  profile.password = password;
  save();
  return me;
}
export async function resendConfirmation() { throw new Error('Demo mode sends no email.'); }

// ── Platform staff ─────────────────────────────────────────────────────────
// Demo mode has no accounts to promote, so the list is kept locally — enough
// to exercise the console. With Supabase these are real memberships.
const ADMIN_KEY = 'forecourt.admins.v1';

const admins = () => {
  try { return JSON.parse(localStorage.getItem(ADMIN_KEY) || '[]'); } catch { return []; }
};
const saveAdmins = (list) => {
  try { localStorage.setItem(ADMIN_KEY, JSON.stringify(list)); } catch { /* ignore */ }
};

// ── Audit log ──────────────────────────────────────────────────────────────
// Mirrors the real database's log_action()/trigger pair: who appointed or
// removed an admin, who suspended a tenant or moved its plan.
const AUDIT_KEY = 'forecourt.audit.v1';

function logAction(action, target, detail) {
  try {
    const list = JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]');
    list.unshift({
      id: uid('log'), actorEmail: getSession()?.email || getSession()?.name || 'staff',
      action, target, detail, createdAt: new Date().toISOString(),
    });
    localStorage.setItem(AUDIT_KEY, JSON.stringify(list.slice(0, 200)));
  } catch { /* the log is a nicety, never a blocker */ }
}

export async function listAuditLog(limit = 100) {
  await delay(80);
  try {
    return JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]').slice(0, limit);
  } catch { return []; }
}

export async function listPlatformAdmins() {
  await delay(80);
  return [{ userId: 'demo', email: 'staff@forecourt.demo', pending: false, createdAt: new Date().toISOString() }]
    .concat(admins());
}

export async function grantPlatformAdmin(email) {
  await delay(160);
  const addr = String(email || '').trim().toLowerCase();
  if (!addr) throw new Error('An email address is required');
  const list = admins();
  if (!list.some((a) => a.email === addr)) {
    list.push({ userId: null, email: addr, pending: true, createdAt: new Date().toISOString() });
    saveAdmins(list);
  }
  logAction('admin.invited', addr);
  return 'invited';
}

export async function revokePlatformAdmin(email) {
  await delay(160);
  const addr = String(email || '').trim().toLowerCase();
  if (addr === 'staff@forecourt.demo') throw new Error('That is the demo staff account, and it stays.');
  saveAdmins(admins().filter((a) => a.email !== addr));
  logAction('admin.revoked', addr);
  return 'revoked';
}
