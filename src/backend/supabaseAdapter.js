import { createClient } from '@supabase/supabase-js';

/**
 * Supabase adapter — the same surface as demo.js, backed by Postgres.
 * Activated automatically when REACT_APP_SUPABASE_URL / _ANON_KEY are set.
 * Run schema.sql once against your project first; it creates the tables, the
 * row-level security policies that keep one dealership out of another's data,
 * and the `brand` storage bucket that holds uploaded logos.
 */

const url = process.env.REACT_APP_SUPABASE_URL;
const key = process.env.REACT_APP_SUPABASE_ANON_KEY || process.env.REACT_APP_SUPABASE_PUBLISHABLE_KEY;

export const isConfigured = Boolean(url && key);

export const supabase = isConfigured
  ? createClient(url, key, { auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true } })
  : null;

const BRAND_BUCKET = 'brand';

const fail = (label) => (error) => { throw new Error(`${label}: ${error.message}`); };

// ── Row ⇄ app shape ────────────────────────────────────────────────────────
const toDealership = (r) => r && ({
  id: r.id, slug: r.slug, name: r.name, tagline: r.tagline || '', city: r.city || '',
  email: r.email || '', phone: r.phone || '', logo: r.logo || '🚘', accent: r.accent || '#2451d6',
  modes: { sale: r.sells !== false, rent: Boolean(r.rents) },
  plan: r.plan || 'starter', status: r.status || 'active', createdAt: r.created_at,
});

const fromDealership = (d) => ({
  slug: d.slug, name: d.name, tagline: d.tagline, city: d.city, email: d.email, phone: d.phone,
  logo: d.logo, accent: d.accent, plan: d.plan, status: d.status,
  ...(d.modes ? { sells: d.modes.sale, rents: d.modes.rent } : {}),
});

const toVehicle = (r) => r && ({
  id: r.id, dealershipId: r.dealership_id, name: r.name, brand: r.brand || '',
  year: r.year, bodyType: r.body_type || 'Saloon', price: r.price, dailyRate: r.daily_rate,
  mileage: r.mileage || 0, fuelType: r.fuel_type || 'Petrol', transmission: r.transmission || 'Automatic',
  seats: r.seats || 5, stock: r.stock ?? 0, highDemand: r.high_demand || false,
  featured: r.featured || false, status: r.status || 'listed',
  description: r.description || '', features: r.features || [], images: r.images || [],
  createdAt: r.created_at,
});

const fromVehicle = (v) => ({
  dealership_id: v.dealershipId, name: v.name, brand: v.brand, year: v.year,
  body_type: v.bodyType, price: v.price ?? null, daily_rate: v.dailyRate ?? null,
  mileage: v.mileage, fuel_type: v.fuelType, transmission: v.transmission, seats: v.seats,
  stock: v.stock, high_demand: v.highDemand, featured: v.featured, status: v.status,
  description: v.description, features: v.features, images: v.images,
});

const toOrder = (r) => r && ({
  id: r.id, dealershipId: r.dealership_id, vehicleId: r.vehicle_id, vehicleName: r.vehicle_name,
  customerName: r.customer_name, customerEmail: r.customer_email, amount: r.amount,
  status: r.status, createdAt: r.created_at,
});

const toBooking = (r) => r && ({
  id: r.id, dealershipId: r.dealership_id, vehicleId: r.vehicle_id, vehicleName: r.vehicle_name,
  customerName: r.customer_name, customerEmail: r.customer_email,
  from: r.starts_on, to: r.ends_on, days: r.days, total: r.total,
  status: r.status, createdAt: r.created_at,
});

// Only send the columns the caller actually changed.
const pick = (patch, map) => Object.fromEntries(
  Object.entries(map).filter(([k]) => patch[k] !== undefined).map(([k, col]) => [col, patch[k]])
);

// ── Dealerships ────────────────────────────────────────────────────────────
export async function listDealerships() {
  const { data, error } = await supabase.from('dealerships').select('*').order('created_at', { ascending: false });
  if (error) fail('listDealerships')(error);
  return (data || []).map(toDealership);
}

export async function getDealership(idOrSlug) {
  const col = /^[0-9a-f-]{36}$/i.test(idOrSlug) ? 'id' : 'slug';
  const { data, error } = await supabase.from('dealerships').select('*').eq(col, idOrSlug).maybeSingle();
  if (error) fail('getDealership')(error);
  return toDealership(data);
}

/**
 * The tenant row and the membership row that grants access to it have to
 * appear together, so this goes through create_dealership() in Postgres rather
 * than a direct insert — which RLS refuses from the client on purpose.
 */
export async function createDealership(d) {
  const { data, error } = await supabase.rpc('create_dealership', { payload: fromDealership(d) });
  if (error) fail('createDealership')(error);
  cachedSession = null;
  return toDealership(Array.isArray(data) ? data[0] : data);
}

export async function updateDealership(id, patch) {
  const payload = {
    ...pick(patch, { slug: 'slug', name: 'name', tagline: 'tagline', city: 'city', email: 'email',
      phone: 'phone', logo: 'logo', accent: 'accent', plan: 'plan', status: 'status' }),
    ...(patch.modes ? { sells: patch.modes.sale, rents: patch.modes.rent } : {}),
  };
  const { data, error } = await supabase.from('dealerships').update(payload).eq('id', id).select().single();
  if (error) fail('updateDealership')(error);
  return toDealership(data);
}

export async function deleteDealership(id) {
  const { error } = await supabase.from('dealerships').delete().eq('id', id);
  if (error) fail('deleteDealership')(error);
}

export async function slugAvailable(slug, exceptId) {
  let q = supabase.from('dealerships').select('id').eq('slug', slug);
  if (exceptId) q = q.neq('id', exceptId);
  const { data, error } = await q;
  if (error) fail('slugAvailable')(error);
  return (data || []).length === 0;
}

// ── Brand assets ───────────────────────────────────────────────────────────
// Logos live in a public bucket under <dealership_id>/…, so the same tenant
// rule that guards the tables guards the files.
export async function uploadLogo(dealershipId, file) {
  const ext = (file.name?.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const path = `${dealershipId}/logo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BRAND_BUCKET).upload(path, file, {
    cacheControl: '31536000', upsert: true, contentType: file.type || undefined,
  });
  if (error) fail('uploadLogo')(error);
  const { data } = supabase.storage.from(BRAND_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/** Best-effort cleanup of a logo we uploaded earlier; ignores anything else. */
export async function removeLogo(logoUrl) {
  const marker = `/storage/v1/object/public/${BRAND_BUCKET}/`;
  const at = String(logoUrl || '').indexOf(marker);
  if (at === -1) return;
  const path = decodeURIComponent(String(logoUrl).slice(at + marker.length).split('?')[0]);
  await supabase.storage.from(BRAND_BUCKET).remove([path]);
}

// ── Vehicles ───────────────────────────────────────────────────────────────
export async function listVehicles(dealershipId) {
  let q = supabase.from('vehicles').select('*').order('created_at', { ascending: false });
  if (dealershipId) q = q.eq('dealership_id', dealershipId);
  const { data, error } = await q;
  if (error) fail('listVehicles')(error);
  return (data || []).map(toVehicle);
}

export async function getVehicle(id) {
  const { data, error } = await supabase.from('vehicles').select('*').eq('id', id).maybeSingle();
  if (error) fail('getVehicle')(error);
  return toVehicle(data);
}

export async function addVehicle(v) {
  const { data, error } = await supabase.from('vehicles').insert(fromVehicle(v)).select().single();
  if (error) fail('addVehicle')(error);
  return toVehicle(data);
}

export async function updateVehicle(id, patch) {
  const payload = pick(patch, {
    name: 'name', brand: 'brand', year: 'year', bodyType: 'body_type', price: 'price',
    dailyRate: 'daily_rate', mileage: 'mileage', fuelType: 'fuel_type', transmission: 'transmission',
    seats: 'seats', stock: 'stock', highDemand: 'high_demand', featured: 'featured',
    status: 'status', description: 'description', features: 'features', images: 'images',
  });
  const { data, error } = await supabase.from('vehicles').update(payload).eq('id', id).select().single();
  if (error) fail('updateVehicle')(error);
  return toVehicle(data);
}

export async function deleteVehicle(id) {
  const { error } = await supabase.from('vehicles').delete().eq('id', id);
  if (error) fail('deleteVehicle')(error);
}

// ── Orders ─────────────────────────────────────────────────────────────────
export async function listOrders(dealershipId) {
  let q = supabase.from('orders').select('*').order('created_at', { ascending: false });
  if (dealershipId) q = q.eq('dealership_id', dealershipId);
  const { data, error } = await q;
  if (error) fail('listOrders')(error);
  return (data || []).map(toOrder);
}

export async function createOrder(o) {
  // decrement_stock is a SQL function (see schema.sql) so the read-modify-write
  // cannot race two buyers into the same last unit.
  const { error: stockErr } = await supabase.rpc('decrement_stock', { p_vehicle_id: o.vehicleId });
  if (stockErr) throw new Error(stockErr.message.includes('out of stock') ? 'SOLD_OUT' : stockErr.message);

  const { data, error } = await supabase.from('orders').insert({
    dealership_id: o.dealershipId, vehicle_id: o.vehicleId, vehicle_name: o.vehicleName,
    customer_name: o.customerName, customer_email: o.customerEmail, amount: o.amount, status: 'pending',
  }).select().single();
  if (error) fail('createOrder')(error);
  return toOrder(data);
}

export async function updateOrderStatus(id, status) {
  const { data, error } = await supabase.from('orders').update({ status }).eq('id', id).select().single();
  if (error) fail('updateOrderStatus')(error);
  return toOrder(data);
}

// ── Bookings ───────────────────────────────────────────────────────────────
export async function listBookings(dealershipId) {
  let q = supabase.from('bookings').select('*').order('created_at', { ascending: false });
  if (dealershipId) q = q.eq('dealership_id', dealershipId);
  const { data, error } = await q;
  if (error) fail('listBookings')(error);
  return (data || []).map(toBooking);
}

export async function createBooking(b) {
  const { data, error } = await supabase.from('bookings').insert({
    dealership_id: b.dealershipId, vehicle_id: b.vehicleId, vehicle_name: b.vehicleName,
    customer_name: b.customerName, customer_email: b.customerEmail,
    starts_on: b.from, ends_on: b.to, days: b.days, total: b.total, status: 'pending',
  }).select().single();
  if (error) fail('createBooking')(error);
  return toBooking(data);
}

export async function updateBookingStatus(id, status) {
  const { data, error } = await supabase.from('bookings').update({ status }).eq('id', id).select().single();
  if (error) fail('updateBookingStatus')(error);
  return toBooking(data);
}

// ── Platform staff ─────────────────────────────────────────────────────────
export async function listPlatformAdmins() {
  const { data, error } = await supabase.rpc('list_platform_admins');
  if (error) fail('listPlatformAdmins')(error);
  return (data || []).map((r) => ({
    userId: r.user_id, email: r.email, pending: Boolean(r.pending), createdAt: r.created_at,
  }));
}

/** Returns 'granted' when the account existed, 'invited' when it did not yet. */
export async function grantPlatformAdmin(email) {
  const { data, error } = await supabase.rpc('grant_platform_admin', { p_email: email });
  if (error) fail('grantPlatformAdmin')(error);
  return data;
}

export async function revokePlatformAdmin(email) {
  const { data, error } = await supabase.rpc('revoke_platform_admin', { p_email: email });
  if (error) fail('revokePlatformAdmin')(error);
  return data;
}

// ── Session ────────────────────────────────────────────────────────────────
// A signed-in user's dealership and role live in the `memberships` table. The
// first sign-in after a signup has no row yet — claim_membership() creates it
// from the storefront details carried in the user's metadata (or from a
// platform-admin invite), which is what makes confirm-by-email signups work.
let cachedSession = null;

export async function loadSession() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) { cachedSession = null; return null; }

  let { data: member } = await supabase
    .from('memberships').select('dealership_id, role').eq('user_id', user.id).maybeSingle();

  if (!member) {
    const { data: claimed, error } = await supabase.rpc('claim_membership');
    if (error) console.warn('claim_membership:', error.message);
    if (claimed) member = { role: claimed.role, dealership_id: claimed.dealership_id };
  }

  cachedSession = {
    // Signed in but not a member of anything yet: the app offers to open a storefront.
    role: member?.role || 'none',
    dealershipId: member?.dealership_id || null,
    userId: user.id,
    email: user.email,
    name: user.user_metadata?.full_name || user.email,
  };
  return cachedSession;
}

export function getSession() { return cachedSession; }

/**
 * Creates the account and carries the storefront details in user metadata, so
 * the tenant can be created the moment there is a session — now if the project
 * signs people straight in, or at first sign-in if it confirms emails first.
 */
export async function signUp({ email, password, fullName, dealership }) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName || '',
        ...(dealership ? { pending_dealership: fromDealership(dealership) } : {}),
      },
    },
  });
  if (error) throw error;

  // Supabase hides "already registered" behind a user with no identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('That email already has an account — sign in instead.');
  }
  if (!data.session) return { confirmationRequired: true, session: null };

  const session = await loadSession();
  return { confirmationRequired: false, session };
}

export async function signIn(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return loadSession();
}

export async function resetPassword(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
  if (error) throw error;
}

export async function signOut() {
  await supabase.auth.signOut();
  cachedSession = null;
  return null;
}
