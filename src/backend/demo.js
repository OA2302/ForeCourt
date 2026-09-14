import { DEALERSHIPS, VEHICLES, ORDERS, BOOKINGS } from './seed';
import { prepareDemoPhoto } from '../lib/image';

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
  };
}

// Images come from webpack `require` and survive JSON round-trips as strings,
// so the store can be persisted wholesale.
let cache = null;

function db() {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? JSON.parse(raw) : fresh();
  } catch {
    cache = fresh();
  }
  // A store saved by an older build has no payments; it does now.
  if (!Array.isArray(cache.payments)) cache.payments = [];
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
    plan: 'starter',
    logo: '🚘',
    accent: '#2451d6',
    modes: { sale: true, rent: false },
    createdAt: new Date().toISOString(),
    ...data,
  };
  db().dealerships.push(d);
  save();
  return clone(d);
}

export async function updateDealership(id, patch) {
  await delay(160);
  const list = db().dealerships;
  const i = list.findIndex((x) => x.id === id);
  if (i === -1) throw new Error('Dealership not found');
  list[i] = { ...list[i], ...patch };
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

export async function createOrder(data) {
  await delay(400);
  const d = db();
  const vehicle = d.vehicles.find((v) => v.id === data.vehicleId);
  if (!vehicle) throw new Error('Vehicle not found');
  if (Number(vehicle.stock) <= 0) throw new Error('SOLD_OUT');

  vehicle.stock = Math.max(0, Number(vehicle.stock) - 1);
  const order = { id: uid('o'), status: 'pending', createdAt: new Date().toISOString(), ...data };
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
  if (Number(vehicle.stock) <= 0) throw new Error('UNAVAILABLE');

  const booking = { id: uid('b'), status: 'pending', createdAt: new Date().toISOString(), ...data };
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
  return setSession({ role: 'platform', name: 'Forecourt staff' });
}

/** Demo mode keeps no credentials — signing up just opens the storefront. */
export async function signUp({ email, fullName, dealership }) {
  const d = await createDealership(dealership);
  const session = setSession({
    role: 'dealer', dealershipId: d.id, email,
    name: fullName || `${d.name} admin`,
  });
  return { confirmationRequired: false, session };
}

export async function signIn() {
  throw new Error('Demo mode has no passwords — pick a dashboard instead.');
}

export async function resetPassword() {
  throw new Error('Demo mode has no passwords.');
}

export async function signOut() {
  await delay(80);
  return setSession(null);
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
  return { provider: 'simulated', planCurrency: 'USD' };
}

export async function setPaymentsProvider() {
  throw new Error('Demo mode has no provider to connect — configure Supabase first.');
}

export async function startPayment({ kind, dealershipId, subjectId, amount, currency, email, detail }) {
  await delay(200);
  if (!(Number(amount) > 0)) throw new Error('A payment needs an amount');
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

export async function settlePayment(reference) {
  await delay(700);                                   // the wait a card takes
  const d = db();
  const p = d.payments.find((x) => x.reference === reference && x.status === 'pending');
  if (!p) throw new Error('No pending payment with that reference');
  p.status = 'paid';
  p.settledAt = new Date().toISOString();

  const paidInFull = p.detail?.intent === 'full';
  const settle = (row) => {
    row.paymentStatus = paidInFull ? 'paid' : 'deposit_paid';
    row.amountPaid = Number(row.amountPaid || 0) + p.amount;
    row.paymentRef = p.reference;
    row.paymentProvider = p.provider;
    if (row.status === 'pending') row.status = 'confirmed';
  };

  if (p.kind === 'order') { const o = d.orders.find((x) => x.id === p.subjectId); if (o) settle(o); }
  if (p.kind === 'booking') { const b = d.bookings.find((x) => x.id === p.subjectId); if (b) settle(b); }
  if (p.kind === 'plan') {
    const dealer = d.dealerships.find((x) => x.id === p.dealershipId);
    if (dealer && p.detail?.plan) {
      dealer.plan = p.detail.plan;
      dealer.planStatus = 'active';
      dealer.planRenewsAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
      dealer.planReference = p.reference;
    }
  }

  save();
  return clone(p);
}

export async function checkoutUrl() {
  throw new Error('Demo mode has no hosted checkout — payments are simulated in the app.');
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

export async function listPayments(dealershipId) {
  await delay(80);
  const rows = db().payments;
  return clone(dealershipId ? rows.filter((p) => p.dealershipId === dealershipId) : rows);
}

// ── Auth links ─────────────────────────────────────────────────────────────
export async function completeAuthCallback() { return getSession(); }
export async function updatePassword() { throw new Error('Demo mode has no passwords.'); }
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
  return 'invited';
}

export async function revokePlatformAdmin(email) {
  await delay(160);
  const addr = String(email || '').trim().toLowerCase();
  if (addr === 'staff@forecourt.demo') throw new Error('That is the demo staff account — it stays.');
  saveAdmins(admins().filter((a) => a.email !== addr));
  return 'revoked';
}
