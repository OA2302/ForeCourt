import { createClient } from '@supabase/supabase-js';
import { dealerWebhookUrl, ALL_PAYMENT_OPTIONS } from '../lib/payouts';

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
const PHOTO_BUCKET = 'photos';
const VIDEO_BUCKET = 'videos';

const fail = (label) => (error) => { throw new Error(`${label}: ${error.message}`); };

// ── Row ⇄ app shape ────────────────────────────────────────────────────────
// snake_case in Postgres, camelCase in React, one translation layer between.
const toDealership = (r) => r && ({
  id: r.id, slug: r.slug, name: r.name, tagline: r.tagline || '', city: r.city || '',
  email: r.email || '', phone: r.phone || '', logo: r.logo || '🚘', accent: r.accent || '#2451d6',
  modes: { sale: r.sells !== false, rent: Boolean(r.rents) },
  plan: r.plan || 'starter', status: r.status || 'active', createdAt: r.created_at,
  // Set by the seed script, never by the dashboard: a real dealership can
  // never accidentally label itself a sample.
  isDemo: r.is_demo === true,
  currency: r.currency || 'USD',
  // Agreed with Forecourt beyond the plan, set only from the console.
  customPhotoLimit: r.custom_photo_limit ?? null,
  customVideoUploads: r.custom_video_uploads === true,

  // Their words. Null means "use the default the storefront supplies".
  heroEyebrow: r.hero_eyebrow ?? null, heroTitle: r.hero_title ?? null, heroBlurb: r.hero_blurb ?? null,
  highlights: r.highlights || [], aboutTitle: r.about_title ?? null, aboutBody: r.about_body ?? null,
  address: r.address || '', hours: r.hours || '',
  saleTerms: r.sale_terms || '', rentalTerms: r.rental_terms || '',

  financeEnabled: Boolean(r.finance_enabled), financeApr: r.finance_apr ?? 9.9,
  financeDepositPct: r.finance_deposit_pct ?? 10, financeTerms: r.finance_terms || [24, 36, 48, 60],

  rentalDeposit: r.rental_deposit ?? null, rentalMinDays: r.rental_min_days ?? 1,
  rentalMaxDays: r.rental_max_days ?? null,
  rentalMinAge: r.rental_min_age ?? 21, rentalMileage: r.rental_mileage ?? null,
  rentalInsurance: r.rental_insurance !== false,

  acceptDeposit: Boolean(r.accept_deposit), acceptFull: Boolean(r.accept_full),
  depositPct: r.deposit_pct ?? 10, depositFlat: r.deposit_flat ?? null,
  payoutAccount: r.payout_account || '',

  planStatus: r.plan_status || 'active', planRenewsAt: r.plan_renews_at, planReference: r.plan_reference,
  planCancelledAt: r.plan_cancelled_at ?? null,

  reserveHoldHours: r.reserve_hold_hours ?? 48, reserveRefundable: r.reserve_refundable !== false,
  testDrives: r.test_drives !== false, partExchange: r.part_exchange !== false,
  waOnCars: r.wa_on_cars !== false, waLabel: r.wa_label || 'ask',
  rentalExcess: r.rental_excess ?? null,
  rentalFuelPolicy: r.rental_fuel_policy || '',
  rentalCancelHours: r.rental_cancel_hours ?? 24,
  rentalLateFee: r.rental_late_fee ?? null,
  successMessage: r.success_message || '',

  socialInstagram: r.social_instagram || '', socialFacebook: r.social_facebook || '',
  socialTiktok: r.social_tiktok || '', socialX: r.social_x || '', socialWhatsapp: r.social_whatsapp || '',
});

const fromDealership = (d) => ({
  slug: d.slug, name: d.name, tagline: d.tagline, city: d.city, email: d.email, phone: d.phone,
  logo: d.logo, accent: d.accent, plan: d.plan, status: d.status, currency: d.currency,
  hero_eyebrow: d.heroEyebrow, hero_title: d.heroTitle, hero_blurb: d.heroBlurb,
  highlights: d.highlights, about_title: d.aboutTitle, about_body: d.aboutBody,
  address: d.address, hours: d.hours, sale_terms: d.saleTerms, rental_terms: d.rentalTerms,
  finance_enabled: d.financeEnabled, finance_apr: d.financeApr,
  finance_deposit_pct: d.financeDepositPct, finance_terms: d.financeTerms,
  rental_deposit: d.rentalDeposit, rental_min_days: d.rentalMinDays, rental_max_days: d.rentalMaxDays,
  rental_min_age: d.rentalMinAge,
  rental_mileage: d.rentalMileage, rental_insurance: d.rentalInsurance,
  accept_deposit: d.acceptDeposit, accept_full: d.acceptFull,
  deposit_pct: d.depositPct, deposit_flat: d.depositFlat, payout_account: d.payoutAccount,
  reserve_hold_hours: d.reserveHoldHours, reserve_refundable: d.reserveRefundable,
  test_drives: d.testDrives, part_exchange: d.partExchange,
  rental_excess: d.rentalExcess, rental_fuel_policy: d.rentalFuelPolicy,
  rental_cancel_hours: d.rentalCancelHours, rental_late_fee: d.rentalLateFee,
  success_message: d.successMessage,
  social_instagram: d.socialInstagram, social_facebook: d.socialFacebook,
  social_tiktok: d.socialTiktok, social_x: d.socialX, social_whatsapp: d.socialWhatsapp,
  ...(d.waOnCars !== undefined ? { wa_on_cars: d.waOnCars } : {}),
  ...(d.waLabel !== undefined ? { wa_label: d.waLabel } : {}),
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

  // Which offers this vehicle carries. Older rows predate the flags, so fall
  // back to whichever price they hold.
  forSale: r.for_sale ?? r.price != null,
  forRent: r.for_rent ?? r.daily_rate != null,

  wasPrice: r.was_price ?? null, condition: r.condition || 'Used', colour: r.colour || '',
  doors: r.doors ?? null, engine: r.engine || '', reg: r.reg || '', owners: r.owners ?? null,
  serviceHistory: r.service_history || '', warrantyMonths: r.warranty_months ?? null,
  financeAvailable: r.finance_available !== false,

  weeklyRate: r.weekly_rate ?? null, monthlyRate: r.monthly_rate ?? null,
  securityDeposit: r.security_deposit ?? null, mileageAllowance: r.mileage_allowance ?? null,
  minDays: r.min_days ?? null, maxDays: r.max_days ?? null, minAge: r.min_age ?? null,
  insuranceIncluded: r.insurance_included ?? null, video: r.video || '',

  // The hire offer's own content, null when it shares the sale side's.
  rentStock: r.rent_stock ?? null,
  rentDescription: r.rent_description ?? '',
  rentImages: r.rent_images || [],
  rentVideo: r.rent_video || '',
});

const fromVehicle = (v) => ({
  dealership_id: v.dealershipId, name: v.name, brand: v.brand, year: v.year,
  body_type: v.bodyType, price: v.price ?? null, daily_rate: v.dailyRate ?? null,
  mileage: v.mileage, fuel_type: v.fuelType, transmission: v.transmission, seats: v.seats,
  stock: v.stock, high_demand: v.highDemand, featured: v.featured, status: v.status,
  description: v.description, features: v.features, images: v.images,
  for_sale: v.forSale, for_rent: v.forRent,
  was_price: v.wasPrice ?? null, condition: v.condition, colour: v.colour, doors: v.doors ?? null,
  engine: v.engine, reg: v.reg, owners: v.owners ?? null, service_history: v.serviceHistory,
  warranty_months: v.warrantyMonths ?? null, finance_available: v.financeAvailable,
  weekly_rate: v.weeklyRate ?? null, monthly_rate: v.monthlyRate ?? null,
  security_deposit: v.securityDeposit ?? null, mileage_allowance: v.mileageAllowance ?? null,
  min_days: v.minDays ?? null, max_days: v.maxDays ?? null, min_age: v.minAge ?? null,
  insurance_included: v.insuranceIncluded ?? null, video: v.video || null,
  rent_stock: v.rentStock ?? null, rent_description: v.rentDescription ?? null,
  rent_images: v.rentImages ?? null, rent_video: v.rentVideo || null,
});

const toOrder = (r) => r && ({
  id: r.id, dealershipId: r.dealership_id, vehicleId: r.vehicle_id, vehicleName: r.vehicle_name,
  customerName: r.customer_name, customerEmail: r.customer_email, amount: r.amount,
  status: r.status, createdAt: r.created_at,
  currency: r.currency || 'USD', intent: r.intent || 'enquiry',
  paymentStatus: r.payment_status || 'unpaid', amountPaid: Number(r.amount_paid || 0),
  paymentRef: r.payment_ref || '', paymentProvider: r.payment_provider || '',
  financeWanted: Boolean(r.finance_wanted), financeDeposit: r.finance_deposit ?? null,
  financeTerm: r.finance_term ?? null, financeMonthly: r.finance_monthly ?? null,
  note: r.note || '', dealerNote: r.dealer_note || '',
  customerId: r.customer_id || null, customerPhone: r.customer_phone || '',
  testDriveAt: r.test_drive_at || null,
  pxWanted: Boolean(r.px_wanted), pxReg: r.px_reg || '',
  pxMileage: r.px_mileage ?? null, pxNotes: r.px_notes || '',
  transferSentAt: r.transfer_sent_at || null,
});

const toBooking = (r) => r && ({
  id: r.id, dealershipId: r.dealership_id, vehicleId: r.vehicle_id, vehicleName: r.vehicle_name,
  customerName: r.customer_name, customerEmail: r.customer_email,
  from: r.starts_on, to: r.ends_on, days: r.days, total: r.total,
  status: r.status, createdAt: r.created_at,
  currency: r.currency || 'USD', intent: r.intent || 'enquiry',
  paymentStatus: r.payment_status || 'unpaid', amountPaid: Number(r.amount_paid || 0),
  paymentRef: r.payment_ref || '', paymentProvider: r.payment_provider || '',
  depositDue: r.deposit_due ?? null, breakdown: r.breakdown || null, note: r.note || '',
  dealerNote: r.dealer_note || '',
  customerId: r.customer_id || null, customerPhone: r.customer_phone || '',
  transferSentAt: r.transfer_sent_at || null,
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
    ...pick(patch, {
      slug: 'slug', name: 'name', tagline: 'tagline', city: 'city', email: 'email',
      phone: 'phone', logo: 'logo', accent: 'accent', plan: 'plan', status: 'status',
      // Staff only, and only when asked for by this name: the billing trigger
      // refuses it from anyone else, and a dealer's settings form carries the
      // whole dealership, whose planStatus may be out of date by then.
      staffPlanStatus: 'plan_status',
      currency: 'currency', heroEyebrow: 'hero_eyebrow', heroTitle: 'hero_title', heroBlurb: 'hero_blurb',
      highlights: 'highlights', aboutTitle: 'about_title', aboutBody: 'about_body',
      address: 'address', hours: 'hours', saleTerms: 'sale_terms', rentalTerms: 'rental_terms',
      financeEnabled: 'finance_enabled', financeApr: 'finance_apr',
      financeDepositPct: 'finance_deposit_pct', financeTerms: 'finance_terms',
      rentalDeposit: 'rental_deposit', rentalMinDays: 'rental_min_days', rentalMaxDays: 'rental_max_days',
      rentalMinAge: 'rental_min_age',
      rentalMileage: 'rental_mileage', rentalInsurance: 'rental_insurance',
      acceptDeposit: 'accept_deposit', acceptFull: 'accept_full',
      depositPct: 'deposit_pct', depositFlat: 'deposit_flat', payoutAccount: 'payout_account',
      reserveHoldHours: 'reserve_hold_hours', reserveRefundable: 'reserve_refundable',
      testDrives: 'test_drives', partExchange: 'part_exchange', waOnCars: 'wa_on_cars', waLabel: 'wa_label',
      rentalExcess: 'rental_excess', rentalFuelPolicy: 'rental_fuel_policy',
      rentalCancelHours: 'rental_cancel_hours', rentalLateFee: 'rental_late_fee',
      successMessage: 'success_message',
      socialInstagram: 'social_instagram', socialFacebook: 'social_facebook',
      socialTiktok: 'social_tiktok', socialX: 'social_x', socialWhatsapp: 'social_whatsapp',
    }),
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
  return dropFile(BRAND_BUCKET, logoUrl);
}

/**
 * A photo, and optionally the card-sized copy of it, written as siblings:
 * `<base>.webp` and `<base>-c.webp`. Only the big one's address is stored —
 * cardUrl() in lib/image.js works the other out — so nothing in the database
 * changes shape, and a photo that has no small copy simply has no srcset.
 *
 * The pair is only written for WebP, which is the one case cardUrl() will
 * derive an address for. That keeps the promise it relies on true: every
 * .webp in this bucket has a -c.webp beside it.
 */
export async function uploadPhoto(dealershipId, file, cardFile) {
  const ext = (file.name?.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const base = `${dealershipId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `${base}.${ext}`;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, file, {
    cacheControl: '31536000', upsert: false, contentType: file.type || undefined,
  });
  if (error) fail('uploadPhoto')(error);

  if (cardFile && ext === 'webp') {
    const { error: cardError } = await supabase.storage.from(PHOTO_BUCKET)
      .upload(`${base}-c.webp`, cardFile, {
        cacheControl: '31536000', upsert: true, contentType: 'image/webp',
      });
    // If only the small one fails, the photo is still fine — it just loads
    // the full file on the grid, which is what happened before any of this.
    if (cardError) console.warn('uploadPhoto: card copy failed', cardError.message);
  }

  const { data } = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function removePhoto(photoUrl) {
  return dropFile(PHOTO_BUCKET, photoUrl);
}

export async function uploadVideo(dealershipId, file) {
  const ext = (file.name?.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
  const path = `${dealershipId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(VIDEO_BUCKET).upload(path, file, {
    cacheControl: '31536000', upsert: false, contentType: file.type || undefined,
  });
  if (error) fail('uploadVideo')(error);
  const { data } = supabase.storage.from(VIDEO_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function removeVideo(videoUrl) {
  return dropFile(VIDEO_BUCKET, videoUrl);
}

/** Deletes a file we hosted; a pasted third-party URL is left well alone. */
async function dropFile(bucket, url) {
  const marker = `/storage/v1/object/public/${bucket}/`;
  const at = String(url || '').indexOf(marker);
  if (at === -1) return;
  const path = decodeURIComponent(String(url).slice(at + marker.length).split('?')[0]);
  await supabase.storage.from(bucket).remove([path]);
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
    forSale: 'for_sale', forRent: 'for_rent', wasPrice: 'was_price', condition: 'condition',
    colour: 'colour', doors: 'doors', engine: 'engine', reg: 'reg', owners: 'owners',
    serviceHistory: 'service_history', warrantyMonths: 'warranty_months',
    financeAvailable: 'finance_available', weeklyRate: 'weekly_rate', monthlyRate: 'monthly_rate',
    securityDeposit: 'security_deposit', mileageAllowance: 'mileage_allowance',
    minDays: 'min_days', maxDays: 'max_days', minAge: 'min_age', insuranceIncluded: 'insurance_included',
    video: 'video', rentStock: 'rent_stock', rentDescription: 'rent_description',
    rentImages: 'rent_images', rentVideo: 'rent_video',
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

/**
 * Placing an order changes no availability. A car comes off the market when the
 * dealer confirms it or money arrives — see dealership_availability() — so an
 * enquiry cannot sell a car out from under anyone, and cancelling gives it back
 * without a second write.
 */
export async function createOrder(o) {
  const { data, error } = await supabase.from('orders').insert({
    dealership_id: o.dealershipId, vehicle_id: o.vehicleId, vehicle_name: o.vehicleName,
    customer_name: o.customerName, customer_email: o.customerEmail, amount: o.amount, status: 'pending',
    customer_id: await currentUserId(), customer_phone: o.customerPhone || '',
    test_drive_at: o.testDriveAt || null,
    px_wanted: Boolean(o.pxWanted), px_reg: o.pxReg || '',
    px_mileage: o.pxMileage ?? null, px_notes: o.pxNotes || '',
    currency: o.currency || 'USD', intent: o.intent || 'enquiry', note: o.note || '',
    finance_wanted: Boolean(o.financeWanted), finance_deposit: o.financeDeposit ?? null,
    finance_term: o.financeTerm ?? null, finance_monthly: o.financeMonthly ?? null,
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
    customer_id: await currentUserId(), customer_phone: b.customerPhone || '',
    starts_on: b.from, ends_on: b.to, days: b.days, total: b.total, status: 'pending',
    currency: b.currency || 'USD', intent: b.intent || 'enquiry', note: b.note || '',
    deposit_due: b.depositDue ?? null, breakdown: b.breakdown || null,
  }).select().single();
  if (error) fail('createBooking')(error);
  return toBooking(data);
}

export async function updateBookingStatus(id, status) {
  const { data, error } = await supabase.from('bookings').update({ status }).eq('id', id).select().single();
  if (error) fail('updateBookingStatus')(error);
  return toBooking(data);
}

/**
 * A word from the dealer to the customer about this specific order or
 * booking — "we're waiting on the finance company", "ready for collection
 * Friday" — distinct from the note the customer left at checkout. Shows up
 * on the customer's own account page, not buried in an email thread.
 */
/**
 * The dealer refunded outside Forecourt — bank transfer, cash, their own
 * provider dashboard. Nothing to send anywhere, this just makes our record
 * match reality so the order stops reading as money we are still holding.
 */
export async function markRefundedOffline({ kind, subjectId }) {
  const table = kind === 'booking' ? 'bookings' : 'orders';
  const { data, error } = await supabase.from(table)
    .update({ payment_status: 'refunded', amount_paid: 0 })
    .eq('id', subjectId).select().single();
  if (error) fail('markRefundedOffline')(error);
  return kind === 'booking' ? toBooking(data) : toOrder(data);
}

export async function setDealerNote({ kind, subjectId, note }) {
  const table = kind === 'booking' ? 'bookings' : 'orders';
  const { data, error } = await supabase.from(table)
    .update({ dealer_note: note || '' }).eq('id', subjectId).select().single();
  if (error) fail('setDealerNote')(error);
  return kind === 'booking' ? toBooking(data) : toOrder(data);
}


// ── Availability ───────────────────────────────────────────────────────────
// Derived, never decremented. These call security-definer functions that return
// counts, because a shopper cannot read the orders and bookings behind them.

/** How many units of each vehicle on a storefront are spoken for: { id: held }. */
export async function dealershipAvailability(dealershipId) {
  const { data, error } = await supabase.rpc('dealership_availability', { p_dealership: dealershipId });
  if (error) { console.warn('dealership_availability:', error.message); return {}; }
  return Object.fromEntries((data || []).map((r) => [r.vehicle_id, Number(r.held || 0)]));
}

/** Units of one vehicle already taken across a date range — bookings and blocks. */
export async function rentalConflicts(vehicleId, from, to) {
  const { data, error } = await supabase.rpc('rental_conflicts', {
    p_vehicle: vehicleId, p_from: from, p_to: to,
  });
  if (error) { console.warn('rental_conflicts:', error.message); return 0; }
  return Number(data || 0);
}

/** Days the date picker should refuse, as YYYY-MM-DD strings. */
export async function rentalBlockedDays(vehicleId) {
  const { data, error } = await supabase.rpc('rental_blocked_days', { p_vehicle: vehicleId });
  if (error) { console.warn('rental_blocked_days:', error.message); return []; }
  return (data || []).map((d) => (typeof d === 'string' ? d.slice(0, 10) : d));
}

// ── Blocked dates a dealer sets by hand (servicing, an offline hire) ───────
const toBlock = (r) => r && ({
  id: r.id, vehicleId: r.vehicle_id, from: r.starts_on, to: r.ends_on, reason: r.reason || '',
});

export async function listBlocks(vehicleId) {
  const { data, error } = await supabase
    .from('vehicle_blocks').select('*').eq('vehicle_id', vehicleId).order('starts_on');
  if (error) fail('listBlocks')(error);
  return (data || []).map(toBlock);
}

export async function addBlock({ vehicleId, from, to, reason }) {
  const { data, error } = await supabase.from('vehicle_blocks')
    .insert({ vehicle_id: vehicleId, starts_on: from, ends_on: to, reason: reason || '' })
    .select().single();
  if (error) fail('addBlock')(error);
  return toBlock(data);
}

export async function removeBlock(id) {
  const { error } = await supabase.from('vehicle_blocks').delete().eq('id', id);
  if (error) fail('removeBlock')(error);
}

// ── Customers ──────────────────────────────────────────────────────────────
// Shoppers get an ordinary email + password account, the same shape as staff —
// signUp()/signIn()/resetPassword() below already handle any account with no
// dealership attached, and claim_membership() in Postgres gives it the
// 'customer' role the moment there is a session. Nothing customer-specific to
// add here; only the profile and saved-vehicle rows that go with the account.

/** The id of whoever is signed in, read from the local session — no round trip. */
async function currentUserId() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

export async function getCustomerProfile() {
  const uid = await currentUserId();
  if (!uid) return null;
  const { data, error } = await supabase
    .from('customer_profiles').select('*').eq('user_id', uid).maybeSingle();
  if (error) fail('getCustomerProfile')(error);
  return data && { userId: data.user_id, fullName: data.full_name || '', phone: data.phone || '' };
}

export async function saveCustomerProfile({ fullName, phone }) {
  const uid = await currentUserId();
  if (!uid) throw new Error('Sign in first');
  const { data, error } = await supabase
    .from('customer_profiles')
    .upsert({ user_id: uid, full_name: fullName || '', phone: phone || '' })
    .select().single();
  if (error) fail('saveCustomerProfile')(error);
  return { userId: data.user_id, fullName: data.full_name || '', phone: data.phone || '' };
}

/** Everything this customer has ordered or booked, newest first. */
export async function myOrders() {
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from('orders').select('*').eq('customer_id', uid).order('created_at', { ascending: false });
  if (error) fail('myOrders')(error);
  return (data || []).map(toOrder);
}

/** A customer calling off their own order or booking. Refunds stay the dealer's call. */
export async function cancelMine({ kind, subjectId }) {
  const { data, error } = await supabase.rpc('cancel_mine', { p_kind: kind, p_subject: subjectId });
  if (error) fail('cancelMine')(error);
  if (!data) throw new Error('This one can no longer be cancelled here. Message the dealership.');
  return { cancelled: true };
}

export async function myBookings() {
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from('bookings').select('*').eq('customer_id', uid).order('created_at', { ascending: false });
  if (error) fail('myBookings')(error);
  return (data || []).map(toBooking);
}

// ── Saved vehicles ─────────────────────────────────────────────────────────
export async function listSavedVehicles() {
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase.from('saved_vehicles').select('vehicle_id').eq('user_id', uid);
  if (error) fail('listSavedVehicles')(error);
  return (data || []).map((r) => r.vehicle_id);
}

export async function saveVehicle(vehicleId) {
  const uid = await currentUserId();
  if (!uid) throw new Error('Sign in to save vehicles');
  const { error } = await supabase
    .from('saved_vehicles').upsert({ user_id: uid, vehicle_id: vehicleId }, { onConflict: 'user_id,vehicle_id' });
  if (error) fail('saveVehicle')(error);
}

export async function unsaveVehicle(vehicleId) {
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase
    .from('saved_vehicles').delete().eq('user_id', uid).eq('vehicle_id', vehicleId);
  if (error) fail('unsaveVehicle')(error);
}

// ── Payments ───────────────────────────────────────────────────────────────
// The provider lives in one row in Postgres. While it says 'simulated' the
// whole flow runs end to end with no keys and no card — same rows, same
// statuses, same screens — and the moment it names a real provider the checkout
// step hands off to the edge function instead. Nothing else in the app changes.
const toPayment = (r) => r && ({
  id: r.id, dealershipId: r.dealership_id, kind: r.kind, subjectId: r.subject_id,
  provider: r.provider, reference: r.reference, amount: Number(r.amount || 0),
  currency: r.currency || 'USD', status: r.status, email: r.email || '',
  detail: r.detail || {}, createdAt: r.created_at, settledAt: r.settled_at,
});

export async function paymentsMode() {
  const { data, error } = await supabase
    .from('platform_settings').select('*').eq('id', 1).maybeSingle();
  if (error || !data) return { provider: 'simulated', planCurrency: 'USD', commission: 0, options: ALL_PAYMENT_OPTIONS };
  return {
    provider: data.payments_provider || 'simulated',
    planCurrency: data.plan_currency || 'USD',
    commission: Number(data.commission_pct) || 0,
    // A database that has not had the latest schema.sql run yet has no such
    // column; offering everything is the same as before it existed.
    options: Array.isArray(data.payment_options) && data.payment_options.length
      ? data.payment_options
      : ALL_PAYMENT_OPTIONS,
  };
}

export async function platformBrand() {
  const { data } = await supabase.from('platform_settings')
    .select('*')
    .eq('id', 1).maybeSingle();
  return {
    name: data?.brand_name || '',
    privacy: data?.legal_privacy || '',
    terms: data?.legal_terms || '',
    // Pricing rides along rather than earning its own round trip; both are
    // read once at boot and neither changes often.
    prices: data?.plan_prices || null,
    currency: data?.plan_currency || null,
    yearlyMonths: data?.yearly_months ?? null,
    // Where dealers get help: Get help in the dashboard.
    supportEmail: data?.support_email || '',
    supportWhatsapp: data?.support_whatsapp || '',
    // Where storefronts live. A database without the columns yet: /d/ links.
    domain: data?.store_domain || '',
    subdomains: Boolean(data?.store_domain && data?.store_subdomains),
  };
}

/** Staff: the email and WhatsApp number dealers see under Get help. */
export async function setSupportContact(email, whatsapp) {
  const { data, error } = await supabase.rpc('set_support_contact', { p_email: email || '', p_whatsapp: whatsapp || '' });
  if (error) throw new Error(error.message);
  return { email: data?.email || '', whatsapp: data?.whatsapp || '' };
}

/** Staff: every account manager, by dealership. */
export async function listAccountManagers() {
  const { data, error } = await supabase.rpc('list_account_managers');
  if (error) return [];
  return (data || []).map((r) => ({
    dealershipId: r.dealership_id, email: r.email, name: r.name || '', phone: r.phone || '',
    linked: Boolean(r.linked), assignedAt: r.assigned_at,
  }));
}

/** Staff: put someone in charge of looking after a dealership, or change who. */
export async function setAccountManager({ dealershipId, email, name, phone }) {
  const { data, error } = await supabase.rpc('set_account_manager', {
    p_dealership: dealershipId, p_email: email || '', p_name: name || '', p_phone: phone || '',
  });
  if (error) throw new Error(error.message);
  return { linked: Boolean(data?.linked) };
}

export async function clearAccountManager(dealershipId) {
  const { error } = await supabase.rpc('clear_account_manager', { p_dealership: dealershipId });
  if (error) throw new Error(error.message);
}

/** A dealership's own people: who looks after them, or null. */
export async function myAccountManager() {
  const { data, error } = await supabase.rpc('my_account_manager');
  if (error || !data?.length) return null;
  return { name: data[0].name || '', email: data[0].email || '', phone: data[0].phone || '' };
}

/** Staff: photos per car and video files, beyond what the plan gives. */
export async function setCustomLimits(dealershipId, { photos, video }) {
  const { data, error } = await supabase.rpc('set_custom_limits', {
    p_dealership: dealershipId, p_photos: photos == null || photos === '' ? null : Number(photos), p_video: Boolean(video),
  });
  if (error) throw new Error(error.message);
  return { photos: data?.photos ?? null, video: Boolean(data?.video) };
}

/** Staff: the platform's own domain, and whether storefronts use subdomains of it. */
export async function setStoreDomain(domain, subdomains) {
  const { data, error } = await supabase.rpc('set_store_domain', { p_domain: domain || null, p_subdomains: Boolean(subdomains) });
  if (error) throw new Error(error.message);
  return { domain: data?.domain || '', subdomains: Boolean(data?.subdomains) };
}

export async function setPlanPricing({ prices, currency, yearlyMonths }) {
  const { data, error } = await supabase.rpc('set_plan_pricing', {
    p_prices: prices, p_currency: currency, p_yearly_months: yearlyMonths,
  });
  if (error) fail('setPlanPricing')(error);
  return { prices: data?.plan_prices, currency: data?.plan_currency, yearlyMonths: data?.yearly_months };
}

export async function cancelPlan() {
  const { data, error } = await supabase.rpc('cancel_plan');
  if (error) fail('cancelPlan')(error);
  return toDealership(data);
}

export async function resumePlan() {
  const { data, error } = await supabase.rpc('resume_plan');
  if (error) fail('resumePlan')(error);
  return toDealership(data);
}

export async function setBrandName(name) {
  const { data, error } = await supabase.rpc('set_brand_name', { p_name: name });
  if (error) fail('setBrandName')(error);
  return data;
}

export async function setLegal({ privacy, terms }) {
  const { error } = await supabase.rpc('set_legal', { p_privacy: privacy || null, p_terms: terms || null });
  if (error) fail('setLegal')(error);
}

export async function setPaymentOptions(options) {
  const { data, error } = await supabase.rpc('set_payment_options', { p_options: options });
  if (error) fail('setPaymentOptions')(error);
  return data;
}

export async function setPaymentsProvider(provider) {
  const { data, error } = await supabase.rpc('set_payments_provider', { p_provider: provider });
  if (error) fail('setPaymentsProvider')(error);
  return data;
}

export async function setCommission(pct) {
  const { data, error } = await supabase.rpc('set_commission', { p_pct: Number(pct) });
  if (error) fail('setCommission')(error);
  return Number(data);
}

// ── How a dealership gets paid ─────────────────────────────────────────────
const toPayout = (r) => r && ({
  method: r.method, bankName: r.bank_name || '', bankCode: r.bank_code || '',
  accountLast4: r.account_last4 || '', accountName: r.account_name || '',
  keyHint: r.key_hint || '', live: r.live, updatedAt: r.updated_at,
  // Only whether one is set: the page says if cards open in Flutterwave's popup.
  hasPublicKey: Boolean(r.public_key),
});

export async function getPayout(dealershipId) {
  const { data, error } = await supabase.from('dealer_payouts').select('*').eq('dealership_id', dealershipId).maybeSingle();
  // A table that isn't there yet (schema not re-run) reads as "not set up".
  if (error) return null;
  return toPayout(data);
}

/** The payments function's own words on failure — which bank, which key, why. */
async function invokePayments(body) {
  const { data, error } = await supabase.functions.invoke('payments', { body });
  if (!error && !data?.error) return data;
  let detail = data;
  if (error) { try { detail = await error.context?.json(); } catch { detail = null; } }
  throw new Error(detail?.error || error?.message || 'The payments service is unavailable right now.');
}

export async function listPayoutBanks() {
  return (await invokePayments({ action: 'payout_banks' })).banks || [];
}

export async function resolvePayoutAccount({ bankCode, accountNumber }) {
  return (await invokePayments({ action: 'payout_resolve', bankCode, accountNumber })).accountName || '';
}

export async function payIntoBank({ dealershipId, bankCode, accountNumber }) {
  return toPayout((await invokePayments({ action: 'payout_bank', dealershipId, bankCode, accountNumber })).payout);
}

export async function saveOwnPaymentKeys({ dealershipId, provider, secretKey, webhookSecret, publicKey = '' }) {
  return toPayout((await invokePayments({ action: 'payout_keys', dealershipId, provider, secretKey, webhookSecret, publicKey })).payout);
}

export async function clearPayout(dealershipId) {
  await invokePayments({ action: 'payout_clear', dealershipId });
  return null;
}

// ── The platform's own keys ─────────────────────────────────────────────────
// Read and written only through the payments function, which holds the vault.
// What comes back is the last four characters and where the key came from —
// the key itself is never sent to a browser again once it has been saved.

export const listPlatformKeys = async () =>
  (await invokePayments({ action: 'platform_keys' })).keys || [];

export const savePlatformKeys = async ({ provider, secretKey, webhookSecret, publicKey = '' }) =>
  (await invokePayments({ action: 'platform_keys_save', provider, secretKey, webhookSecret, publicKey })).keys || [];

export const clearPlatformKeys = async (provider) =>
  (await invokePayments({ action: 'platform_keys_clear', provider })).keys || [];

export const payoutWebhookUrl = (dealershipId) => dealerWebhookUrl(url, dealershipId);

// ── Storefront assistant (Scale plan) ──────────────────────────────────────
/** Whether the platform has the assistant switched on at all. */
export async function assistantEnabled() {
  const { data } = await supabase.from('platform_settings').select('assistant_enabled').eq('id', 1).maybeSingle();
  return Boolean(data?.assistant_enabled);
}

export async function setAssistantEnabled(on) {
  const { data, error } = await supabase.rpc('set_assistant_enabled', { p_on: Boolean(on) });
  if (error) fail('setAssistantEnabled')(error);
  return data;
}

/**
 * functions.invoke() hides the response body on a non-2xx, and the body is
 * where the useful part is — which limit was hit, or that it isn't switched
 * on. Read it back out so the widget can say something human.
 */
async function invokeAssistant(body) {
  const { data, error } = await supabase.functions.invoke('assistant', { body });
  if (!error) return data;
  let detail = null;
  try { detail = await error.context?.json(); } catch { /* not JSON */ }
  const err = new Error(detail?.error || 'The assistant is unavailable right now.');
  err.code = detail?.code || 'server';
  throw err;
}

export const askAssistant = ({ slug, message, history, lastOffer }) =>
  invokeAssistant({ action: 'ask', slug, message, history, lastOffer });

export const sendFeedback = ({ slug, category, body, contact }) =>
  invokeAssistant({ action: 'feedback', slug, category, body, contact });

/** A signed-in customer's saved chat with this storefront; `adopt` is the one they had signed out. */
export const assistantHistory = ({ slug, adopt = [] }) =>
  invokeAssistant({ action: 'history', slug, adopt });

export const clearAssistantChat = ({ slug }) =>
  invokeAssistant({ action: 'clear', slug });

const toFeedback = (r) => r && ({
  id: r.id, dealershipId: r.dealership_id, customerId: r.customer_id || null,
  category: r.category, body: r.body, contact: r.contact || '', status: r.status, createdAt: r.created_at,
});

export async function listFeedback(dealershipId) {
  const { data, error } = await supabase.from('dealer_feedback').select('*')
    .eq('dealership_id', dealershipId).order('created_at', { ascending: false }).limit(200);
  if (error) fail('listFeedback')(error);
  return (data || []).map(toFeedback);
}

export async function markFeedback(id, status) {
  const { error } = await supabase.from('dealer_feedback').update({ status }).eq('id', id);
  if (error) fail('markFeedback')(error);
}

// ── What the assistant has been told ────────────────────────────────────────

const toNote = (r) => r && ({
  id: r.id, dealershipId: r.dealership_id, topic: r.topic, body: r.body,
  enabled: r.enabled !== false, updatedAt: r.updated_at, createdAt: r.created_at,
});

export async function listKnowledge(dealershipId) {
  const { data, error } = await supabase.from('dealer_knowledge').select('*')
    .eq('dealership_id', dealershipId).order('updated_at', { ascending: false }).limit(200);
  if (error) fail('listKnowledge')(error);
  return (data || []).map(toNote);
}

export async function saveKnowledge({ id, dealershipId, topic, body, enabled = true }) {
  const row = { topic: topic.trim(), body: body.trim(), enabled, updated_at: new Date().toISOString() };
  const q = id
    ? supabase.from('dealer_knowledge').update(row).eq('id', id)
    : supabase.from('dealer_knowledge').insert({ ...row, dealership_id: dealershipId });
  const { data, error } = await q.select().single();
  if (error) fail('saveKnowledge')(error);
  return toNote(data);
}

export async function deleteKnowledge(id) {
  const { error } = await supabase.from('dealer_knowledge').delete().eq('id', id);
  if (error) fail('deleteKnowledge')(error);
}

const toGap = (r) => r && ({
  id: r.id, dealershipId: r.dealership_id, question: r.question,
  asks: r.asks, handled: Boolean(r.handled), lastAt: r.last_at,
});

export async function listAssistantGaps(dealershipId) {
  const { data, error } = await supabase.from('assistant_gaps').select('*')
    .eq('dealership_id', dealershipId).eq('handled', false)
    .order('asks', { ascending: false }).order('last_at', { ascending: false }).limit(50);
  if (error) fail('listAssistantGaps')(error);
  return (data || []).map(toGap);
}

export async function dismissGap(id) {
  const { error } = await supabase.from('assistant_gaps').update({ handled: true }).eq('id', id);
  if (error) fail('dismissGap')(error);
}

/**
 * What comes off a bigger plan for the signed-in dealership right now.
 * A database that has not been given upgrade_credit() yet answers with an
 * error; that reads as nothing off, and the full price is what the older
 * start_payment() expects anyway.
 */
export async function upgradeCredit(plan) {
  const { data, error } = await supabase.rpc('upgrade_credit', { p_plan: plan });
  if (error) return 0;
  return Number(data) || 0;
}

export async function startPayment({ kind, dealershipId, subjectId, amount, currency, email, detail }) {
  const { data, error } = await supabase.rpc('start_payment', {
    p_kind: kind,
    p_dealership: dealershipId ?? null,
    p_subject: subjectId ?? null,
    p_amount: amount,
    p_currency: currency || 'USD',
    p_email: email || '',
    p_detail: detail || {},
  });
  if (error) fail('startPayment')(error);
  return toPayment(Array.isArray(data) ? data[0] : data);
}

/**
 * Hands a pending payment to the provider and returns the URL to send the
 * customer to. Only called once a real provider is configured — see
 * supabase/functions/payments for the server half.
 */
export async function checkoutUrl(payment, returnUrl, method = 'card', saveCard = false) {
  const data = await invokePayments({ action: 'checkout', reference: payment.reference, returnUrl, method, saveCard });
  if (!data?.url) throw new Error('The payment provider did not return a checkout link.');
  return data.url;
}

/** Which ways this payment can be made, decided by the account it would go into. */
export async function paymentMethods(reference) {
  return invokePayments({ action: 'methods', reference });
}

/**
 * A card on Flutterwave's popup over Forecourt: the popup's settings. When the
 * account has no popup set up the server answers with its hosted page instead,
 * returned as { url } so the sheet can still send the buyer there.
 */
export async function inlineCheckout(payment, saveCard = false) {
  const data = await invokePayments({
    action: 'checkout', reference: payment.reference, method: 'card', saveCard, inline: true,
    returnUrl: `${window.location.origin}/pay/return?reference=${payment.reference}`,
  });
  if (data?.inline) return { inline: data.inline };
  if (data?.url) return { url: data.url };
  throw new Error('The payment provider did not answer. Try again in a moment.');
}

/** A one-time account to transfer into, shown on Forecourt: { account } or { status: 'paid' }. */
export async function startTransfer(reference, fresh = false) {
  return invokePayments({ action: 'transfer_start', reference, fresh });
}

/** Paid yet? From the database only, cheap enough to ask every few seconds. */
export async function paymentState(reference) {
  return invokePayments({ action: 'status', reference });
}

/**
 * Simulated mode only — live payments are settled by the provider webhook.
 * `card` is the test-mode card a plan should renew on: what to show of it,
 * brand, last four and expiry, and nothing else.
 */
export async function settlePayment(reference, card = null) {
  const { data, error } = await supabase.rpc('settle_payment', { p_reference: reference, p_card: card });
  if (error) fail('settlePayment')(error);
  return toPayment(Array.isArray(data) ? data[0] : data);
}

// ── Renewing a plan by itself ──────────────────────────────────────────────
const toPlanCard = (r) => r && ({
  provider: r.provider, brand: r.brand || 'Card', last4: r.last4 || '',
  expMonth: r.exp_month ?? null, expYear: r.exp_year ?? null, savedAt: r.saved_at,
});
const toRenewal = (r) => r && ({
  id: r.id, dealershipId: r.dealership_id, periodEnds: r.period_ends, attemptedAt: r.attempted_at,
  outcome: r.outcome, message: r.message || '', reference: r.reference || '',
  amount: Number(r.amount || 0), currency: r.currency || '',
});

/** The card a dealership's plan renews on, or null. */
export async function planCard(dealershipId) {
  const { data, error } = await supabase.from('plan_cards').select('*').eq('dealership_id', dealershipId).maybeSingle();
  if (error) return null;   // a database without the table yet reads as "no card"
  return toPlanCard(data);
}

export async function removePlanCard() {
  const { error } = await supabase.rpc('remove_plan_card');
  if (error) fail('removePlanCard')(error);
}

/** Renewal tries, newest first: one dealership's, or everyone's for staff. */
export async function listRenewals(dealershipId = null, limit = 50) {
  let q = supabase.from('plan_renewals').select('*').order('attempted_at', { ascending: false }).limit(limit);
  if (dealershipId) q = q.eq('dealership_id', dealershipId);
  const { data, error } = await q;
  if (error) return [];
  return (data || []).map(toRenewal);
}

/** Staff: run today's renewals now, rather than wait for the morning job. */
export async function runRenewalsNow() {
  return invokePayments({ action: 'renew_now' });
}

export async function switchToFree() {
  const { data, error } = await supabase.rpc('switch_to_free');
  if (error) fail('switchToFree')(error);
  return toDealership(data);
}

// ── Direct bank transfers ──────────────────────────────────────────────────
const toTransferAccount = (r) => r && ({
  bankName: r.bank_name, bankCode: r.bank_code || '', accountNumber: r.account_number,
  accountName: r.account_name, verified: Boolean(r.verified), enabled: r.enabled !== false,
  updatedAt: r.updated_at,
});

/** The dealership's own transfer details, for its Getting paid page. */
export async function transferAccount(dealershipId) {
  const { data, error } = await supabase.from('dealer_transfer_accounts').select('*').eq('dealership_id', dealershipId).maybeSingle();
  if (error) return null;
  return toTransferAccount(data);
}

/** Checked with the bank by the payments function where it can be, then kept. */
export async function saveTransferAccount({ dealershipId, bankCode, bankName, accountNumber, accountName, enabled }) {
  const data = await invokePayments({ action: 'transfer_account', dealershipId, bankCode, bankName, accountNumber, accountName, enabled });
  return toTransferAccount(data.account);
}

export async function clearTransferAccount(dealershipId) {
  await invokePayments({ action: 'transfer_account_clear', dealershipId });
  return null;
}

/** A buyer's view: where to send it for their own open order, or null. */
export async function transferDetailsFor(kind, subjectId) {
  const { data, error } = await supabase.rpc('transfer_details_for', { p_kind: kind, p_subject: subjectId });
  if (error) return null;
  const r = Array.isArray(data) ? data[0] : data;
  return r ? {
    bankName: r.bank_name, accountNumber: r.account_number, accountName: r.account_name,
    verified: Boolean(r.verified), reference: r.reference,
  } : null;
}

export async function markTransferSent(kind, subjectId) {
  const { data, error } = await supabase.rpc('mark_transfer_sent', { p_kind: kind, p_subject: subjectId });
  if (error) fail('markTransferSent')(error);
  return data;
}

/** The dealership recording money that has reached its account. */
export async function recordTransfer(kind, subjectId, amount) {
  const { data, error } = await supabase.rpc('record_transfer', { p_kind: kind, p_subject: subjectId, p_amount: Number(amount) });
  if (error) fail('recordTransfer')(error);
  return toPayment(Array.isArray(data) ? data[0] : data);
}

// ── Storefront visitors ────────────────────────────────────────────────────
/** Counted once per visitor per day by the database; never allowed to break a page. */
export async function recordVisit(dealershipId) {
  try { await supabase.rpc('record_visit', { p_dealership: dealershipId }); } catch { /* a missed count is fine */ }
}

/** Someone opened a WhatsApp chat from a car. Never holds up the link opening. */
export async function recordWhatsappTap(vehicleId) {
  try { await supabase.rpc('record_whatsapp_tap', { p_vehicle: vehicleId }); } catch { /* a missed count is fine */ }
}

/** WhatsApp chats opened per car per day since `sinceIso`, for one dealership. */
export async function listWhatsappTaps(dealershipId, sinceIso) {
  const { data, error } = await supabase.from('whatsapp_taps').select('vehicle_id, day, taps')
    .eq('dealership_id', dealershipId).gte('day', String(sinceIso).slice(0, 10)).limit(5000);
  if (error) return [];
  return (data || []).map((r) => ({ vehicleId: r.vehicle_id, day: r.day, taps: Number(r.taps || 0) }));
}

/** Whether dealers may upload video files, or only link to YouTube or Vimeo. */
export async function videoUploadsEnabled() {
  const { data } = await supabase.from('platform_settings').select('video_uploads').eq('id', 1).maybeSingle();
  return Boolean(data?.video_uploads);
}

export async function setVideoUploads(on) {
  const { data, error } = await supabase.rpc('set_video_uploads', { p_on: Boolean(on) });
  if (error) fail('setVideoUploads')(error);
  return data;
}

/** Hourly visitor counts since `sinceIso`, for one dealership or all (staff). */
export async function listVisits(sinceIso, dealershipId = null) {
  let q = supabase.from('storefront_visits').select('*').gte('hour', sinceIso).order('hour', { ascending: true }).limit(20000);
  if (dealershipId) q = q.eq('dealership_id', dealershipId);
  const { data, error } = await q;
  if (error) return [];
  return (data || []).map((r) => ({ dealershipId: r.dealership_id, hour: r.hour, visitors: Number(r.visitors || 0) }));
}

/**
 * Gives back a settled payment. Simulated mode does it directly in Postgres,
 * the same split as settling one; live mode has to go through the edge
 * function, since only it holds a key the real provider will act on. The
 * function itself checks the caller owns the dealership this belongs to.
 */
export async function refundPayment({ kind, subjectId, reference, provider }) {
  if (provider === 'simulated') {
    const { data, error } = await supabase.rpc('refund_payment', { p_kind: kind, p_subject: subjectId });
    if (error) fail('refundPayment')(error);
    if (!data) throw new Error('No settled payment found to refund.');
    return { refunded: true };
  }
  const { data, error } = await supabase.functions.invoke('payments', {
    body: { action: 'refund', reference },
  });
  if (error) throw new Error(`Could not reach the payment provider: ${error.message}`);
  if (data?.error) throw new Error(data.error);
  return data;
}

/**
 * The receipt/alert emails — best effort, never allowed to break the flow it
 * describes. A missed email is a much smaller problem than a failed order, so
 * this swallows its own errors rather than surfacing them to the customer.
 */
export async function notify(payload) {
  // The whole payload. This used to pass on only type, kind, subjectId and
  // amount, so the dealership id the welcome and cancellation emails need
  // was dropped, and the notify function refused both.
  try {
    await supabase.functions.invoke('notify', { body: payload });
  } catch { /* the transaction already happened; a missed email is not worth blocking on */ }
}

/** After a redirect back from a live provider: ask the server what happened. */
export async function verifyPayment(reference) {
  const { data, error } = await supabase.functions.invoke('payments', {
    body: { action: 'verify', reference },
  });
  if (error) throw new Error(error.message);
  return data;
}

const toReceipt = (r) => r && ({
  reference: r.reference, status: r.status, kind: r.kind, amount: Number(r.amount || 0), currency: r.currency || 'USD',
  createdAt: r.created_at, settledAt: r.settled_at || null, refundedAt: r.refunded_at || null,
  method: r.method || '', intent: r.intent || '', item: r.item || '', plan: r.plan || '', term: r.term || '',
  startsOn: r.starts_on || null, endsOn: r.ends_on || null,
  dealershipName: r.dealership_name || '', dealershipSlug: r.dealership_slug || '',
  totalPrice: r.total_price == null ? null : Number(r.total_price),
  paidSoFar: r.paid_so_far == null ? null : Number(r.paid_so_far),
  testMode: Boolean(r.test_mode),
  successMessage: r.success_message || '',
});

/**
 * What a receipt link shows, to anyone holding the reference. The page a
 * hosted checkout returns to reads this: the payments table itself is only
 * readable by the dealership, so a buyer reading it was always told their
 * payment could not be found. A database without payment_receipt yet falls
 * back to the old read, which still works for the dealership's own staff.
 */
export async function paymentReceipt(reference) {
  const { data, error } = await supabase.rpc('payment_receipt', { p_reference: reference });
  if (!error) return toReceipt(Array.isArray(data) ? data[0] : data);
  const p = await getPayment(reference).catch(() => null);
  return p && {
    reference: p.reference, status: p.status, kind: p.kind, amount: p.amount, currency: p.currency,
    createdAt: p.createdAt, settledAt: p.settledAt || null, refundedAt: null,
    method: p.detail?.method || '', intent: p.detail?.intent || '', item: p.detail?.vehicle || '',
    plan: p.detail?.plan || '', term: p.detail?.term || '', startsOn: null, endsOn: null,
    dealershipName: p.detail?.dealership || '', dealershipSlug: '', totalPrice: null, paidSoFar: null,
    testMode: p.provider === 'simulated',
  };
}

const toAccount = (r) => r && ({
  id: r.user_id, email: r.email || '', name: r.full_name || '', phone: r.phone || '',
  createdAt: r.created_at, lastSignInAt: r.last_sign_in_at || null, confirmed: Boolean(r.confirmed),
  role: r.role, dealershipName: r.dealership_name || '', dealershipSlug: r.dealership_slug || '',
  signedUpAt: r.signed_up_at || '',
  used: (Array.isArray(r.used) ? r.used : []).map((u) => ({
    name: u.name, slug: u.slug, orders: Number(u.orders || 0), bookings: Number(u.bookings || 0), saved: Number(u.saved || 0),
  })),
});

/** Staff: real and test money per dealership, so test checkouts never read as income. */
export async function platformMoney() {
  const { data, error } = await supabase.rpc('platform_money');
  if (error) throw new Error(error.message);
  return (data || []).map((r) => ({
    dealershipId: r.dealership_id, currency: r.currency || 'USD',
    realPaid: Number(r.real_paid || 0), testPaid: Number(r.test_paid || 0),
    realPlan: Boolean(r.real_plan), isDemo: Boolean(r.is_demo),
  }));
}

/** Staff: everyone who has signed up, newest first, and where they belong. */
export async function listAccounts() {
  const { data, error } = await supabase.rpc('list_accounts');
  if (error) fail('listAccounts')(error);
  return (data || []).map(toAccount);
}

export async function getPayment(reference) {
  const { data, error } = await supabase.from('payments').select('*').eq('reference', reference).maybeSingle();
  if (error) fail('getPayment')(error);
  return toPayment(data);
}

export async function listPayments(dealershipId) {
  let q = supabase.from('payments').select('*').order('created_at', { ascending: false }).limit(100);
  if (dealershipId) q = q.eq('dealership_id', dealershipId);
  const { data, error } = await q;
  if (error) fail('listPayments')(error);
  return (data || []).map(toPayment);
}

// ── Platform staff ─────────────────────────────────────────────────────────
export async function listPlatformAdmins() {
  const { data, error } = await supabase.rpc('list_platform_admins');
  if (error) fail('listPlatformAdmins')(error);
  return (data || []).map((r) => ({
    userId: r.user_id, email: r.email, pending: Boolean(r.pending), createdAt: r.created_at, isOwner: Boolean(r.is_owner),
  }));
}

/**
 * Who did what: appointing/removing an admin, and suspending or moving a
 * dealership's plan (the latter caught by a database trigger, so it is logged
 * however the change was made, not only through a dedicated action).
 */
export async function listAuditLog(limit = 100) {
  const { data, error } = await supabase.rpc('list_audit_log', { p_limit: limit });
  if (error) fail('listAuditLog')(error);
  return (data || []).map((r) => ({
    id: r.id, actorEmail: r.actor_email || 'system', action: r.action,
    target: r.target || '', detail: r.detail || {}, createdAt: r.created_at,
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

  // An account manager has no membership; claim_membership() says so, and
  // these are the dealerships they may open.
  let manages = [];
  if (member?.role === 'manager') {
    const { data } = await supabase.rpc('managed_dealerships');
    manages = (data || []).map((d) => ({
      id: d.id, name: d.name, slug: d.slug, plan: d.plan, logo: d.logo || '🚘', accent: d.accent || '#2451d6', city: d.city || '',
    }));
  }

  cachedSession = {
    // Signed in but not a member of anything yet: the app offers to open a storefront.
    role: member?.role || 'none',
    dealershipId: member?.dealership_id || null,
    userId: user.id,
    email: user.email,
    name: user.user_metadata?.full_name || user.email,
    ...(member?.role === 'manager' ? { manages } : {}),
  };
  return cachedSession;
}

export function getSession() { return cachedSession; }

/**
 * Creates the account and carries the storefront details in user metadata, so
 * the tenant can be created the moment there is a session — now if the project
 * signs people straight in, or at first sign-in if it confirms emails first.
 */
export async function signUp({ email, password, fullName, dealership, signedUpAt }) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Where the confirmation link lands. Without this Supabase sends people
      // to the project's Site URL, which is why a confirmed account used to
      // open a page that did nothing.
      emailRedirectTo: `${window.location.origin}/auth/callback`,
      data: {
        full_name: fullName || '',
        ...(dealership ? { pending_dealership: fromDealership(dealership) } : {}),
        // The storefront a customer signed up on, so the console can say where they came from.
        ...(signedUpAt?.slug ? { signed_up_at: { slug: signedUpAt.slug, name: signedUpAt.name || '' } } : {}),
      },
    },
  });
  if (error) throw error;

  // Supabase hides "already registered" behind a user with no identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('That email already has an account. Sign in instead.');
  }
  if (!data.session) return { confirmationRequired: true, session: null };

  const session = await loadSession();
  return { confirmationRequired: false, session };
}

export async function signIn(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  // A closed account is banned in Supabase until it is deleted.
  if (error && /banned/i.test(error.message)) throw new Error('This account has been closed.');
  if (error) throw error;
  return loadSession();
}

export async function resetPassword(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/auth/callback?intent=recovery`,
  });
  if (error) throw error;
}

/**
 * Finishes whatever the emailed link started. Supabase sends people back in one
 * of three shapes depending on the project's settings, and all three land here:
 *   ?code=…            PKCE — exchange it for a session
 *   #access_token=…    implicit — the client library has already consumed it
 *   ?token_hash=&type= the newer verify links
 * Returns the session it ended up with, or throws with something readable.
 */
export async function completeAuthCallback() {
  const url = new URL(window.location.href);
  const q = url.searchParams;
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));

  const problem = q.get('error_description') || hash.get('error_description') || q.get('error') || hash.get('error');
  if (problem) throw new Error(decodeURIComponent(problem).replace(/\+/g, ' '));

  const code = q.get('code');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
  }

  const tokenHash = q.get('token_hash');
  const type = q.get('type');
  if (!code && tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) throw error;
  }

  // detectSessionInUrl already handled #access_token before we got here.
  return loadSession();
}

export async function updatePassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  return loadSession();
}

/** Send the confirmation email again — links expire, and spam folders happen. */
export async function resendConfirmation(email) {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
  });
  if (error) throw error;
}

export async function signOut() {
  await supabase.auth.signOut();
  cachedSession = null;
  return null;
}

/**
 * Removing the auth.users row is an admin-API call the client's own key
 * cannot make, so this goes through the account edge function — scoped to
 * customers; a dealer or platform account gets a clear refusal instead.
 */
export async function deleteAccount() {
  const { data, error } = await supabase.functions.invoke('account', { body: { action: 'delete' } });
  if (error) throw new Error(`Could not reach the account service: ${error.message}`);
  if (data?.error) throw new Error(data.error);
  await supabase.auth.signOut();
  cachedSession = null;
  return true;
}
