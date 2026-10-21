/**
 * Demo seed — three tenants that each exercise a different business model:
 * one sells only, one rents only, one does both. Everything the app renders
 * in demo mode originates here.
 */

// webpack returns either the URL or a module namespace depending on how the
// asset rule resolves, so unwrap defensively.
const img = (n) => {
  const m = require(`../images/${n}.jpeg`);
  return m && m.default ? m.default : m;
};

/**
 * Every bullet below maps to something the app actually checks — `deposits`,
 * `rentals`, `finance` and `video` gate the matching toggle in Storefront
 * settings, `listings` gates adding a vehicle and what the storefront shows.
 * If a capability is added here it needs a real check somewhere, not just a
 * line of copy — that gap (plans that were pure marketing text) is why this
 * file carries these flags at all now.
 */
export const PLANS = {
  free: { id: 'free', name: 'Free', price: 0, listings: 5, seats: 1, photos: 8,
    deposits: false, rentals: false, finance: false, video: false, assistant: false,
    features: ['Up to 5 listings, 8 photos each', 'Hosted storefront', 'Enquiries and WhatsApp chats', 'Email support'] },
  starter: { id: 'starter', name: 'Starter', price: 49, listings: 25, seats: 2, photos: 12,
    deposits: true, rentals: false, finance: false, video: false, assistant: false,
    features: ['Up to 25 listings, 12 photos each', 'Take deposits or full payment online', 'Notes to customers on their orders', 'Email support'] },
  growth: { id: 'growth', name: 'Growth', price: 149, listings: 150, seats: 8, photos: 15,
    deposits: true, rentals: true, finance: true, video: true, assistant: false,
    features: ['Up to 150 listings, 15 photos each', 'Rentals with rate cards', 'Finance calculator', 'Vehicle walkaround video', 'Priority support'] },
  // Prices here must match plan_price() in schema.sql — that is what actually
  // decides whether a plan payment is enough to buy the plan.
  // photos must match plan_photos() in schema.sql, which refuses any more.
  scale: { id: 'scale', name: 'Scale', price: 399, listings: Infinity, seats: Infinity, photos: 20,
    deposits: true, rentals: true, finance: true, video: true, assistant: true,
    features: ['Unlimited listings, 20 photos each', 'Everything in Growth', 'Chat assistant on your storefront', 'Dedicated account manager', 'Custom photo and video limits'] },
};

/**
 * Rental rate cards follow the trade's usual shape: a week costs about six
 * days, a month about twenty-two, so longer hires get cheaper per day without
 * anyone having to price each tier by hand.
 */
const vehicle = (o) => {
  const forSale = o.price != null;
  const forRent = o.dailyRate != null;
  const rates = forRent ? {
    weeklyRate: Math.round(o.dailyRate * 6.2),
    monthlyRate: Math.round(o.dailyRate * 22),
    securityDeposit: Math.round(o.dailyRate * 3),
    mileageAllowance: 200,
    minDays: 1,
    insuranceIncluded: true,
  } : {};

  return {
    transmission: 'Automatic', fuelType: 'Petrol', seats: 5,
    stock: 1, highDemand: false, featured: false, status: 'listed',
    features: [], condition: 'Used', doors: 5, colour: '', engine: '',
    financeAvailable: true,
    forSale, forRent,
    ...rates,
    ...o,
  };
};

export const DEALERSHIPS = [
  {
    id: 'dl_northgate',
    slug: 'northgate-motors',
    name: 'Northgate Motors',
    tagline: 'Family-run since 1994. Every car inspected, every price on the window.',
    city: 'Leeds, UK',
    email: 'sales@northgatemotors.example',
    phone: '+44 113 496 0182',
    logo: '/showrooms/northgate-motors.svg',
    accent: '#1f6feb',
    modes: { sale: true, rent: false },
    plan: 'growth',
    status: 'active',
    isDemo: true,
    socialWhatsapp: '+2348134990495',   // the platform owner's, for testing the WhatsApp link
    createdAt: '2024-03-11T09:00:00Z',
    currency: 'GBP',
    heroEyebrow: 'Used car sales · Leeds',
    heroTitle: null,
    heroBlurb: null,
    highlights: ['117-point inspection on every car', 'Swaps welcome, checked the same day', '6 months warranty as standard'],
    aboutTitle: 'Thirty years on the same corner',
    aboutBody: 'We started on Northgate in 1994 with six cars and a phone box. We still buy most of our stock locally, still check every car ourselves, and still put the price on the windscreen. Come and kick the tyres. The kettle is on.',
    address: '212 Northgate, Leeds LS2 8QT',
    hours: 'Mon–Fri 9–6 · Sat 9–5 · Sun 11–4',
    saleTerms: 'All cars sold with 12 months MOT, a fresh service and 6 months parts-and-labour warranty. Swaps welcome.',
    financeEnabled: true,
    financeApr: 9.9,
    financeDepositPct: 10,
    financeTerms: [24, 36, 48, 60],
    acceptDeposit: true,
    acceptFull: false,
    depositPct: 5,
    reserveHoldHours: 48,
    reserveRefundable: true,
    testDrives: true,
    partExchange: true,
  },
  {
    id: 'dl_verde',
    slug: 'verde-rentals',
    name: 'Verde Rentals',
    tagline: 'Electric and hybrid rentals by the day. Pick up in the city, drop off anywhere.',
    city: 'Lisbon, PT',
    email: 'hello@verderentals.example',
    phone: '+351 21 040 7788',
    logo: '/showrooms/verde-rentals.svg',
    accent: '#0f8a5f',
    modes: { sale: false, rent: true },
    plan: 'growth',
    status: 'active',
    isDemo: true,
    socialWhatsapp: '+2348134990495',   // the platform owner's, for testing the WhatsApp link
    createdAt: '2024-09-02T09:00:00Z',
    currency: 'EUR',
    heroEyebrow: 'Electric car hire · Lisbon',
    heroTitle: 'Rent something quiet',
    heroBlurb: 'Every car in the fleet is electric or hybrid, charged and waiting. Pick up in Alcântara, drop off anywhere in the city.',
    highlights: ['Insurance and charging card included', 'Free cancellation up to 24h before', 'Airport delivery from €25'],
    aboutTitle: 'Why electric only',
    aboutBody: 'Lisbon is hilly, dense and increasingly closed to combustion engines. Electric cars park free in the blue zones, take the bus lanes on the Eixo Norte-Sul, and never smell of diesel in a tunnel. We started with two Zoes in 2021 and have not bought a petrol car since.',
    address: 'Rua da Cintura 44, 1350-353 Lisboa',
    hours: 'Desk open daily 8–20 · Key return any time',
    rentalTerms: 'Minimum age 21 with two years of licence. 200 km per day included, €0.18 per km after. Fuel-to-fuel policy does not apply. Return it with any charge you like.',
    rentalDeposit: 250,
    rentalMinDays: 1,
    rentalMinAge: 21,
    rentalMileage: 200,
    rentalInsurance: true,
    acceptDeposit: true,
    acceptFull: true,
    depositPct: 20,
    rentalExcess: 900,
    rentalFuelPolicy: 'Bring it back with any charge you like. We never bill for electricity.',
    rentalCancelHours: 24,
    testDrives: false,
    partExchange: false,
  },
  {
    id: 'dl_apex',
    slug: 'apex-performance',
    name: 'Apex Performance',
    tagline: 'Specialist performance cars. Buy outright, or take one for the weekend first.',
    city: 'Austin, TX',
    email: 'desk@apexperformance.example',
    phone: '+1 512 555 0140',
    logo: '/showrooms/apex-performance.svg',
    accent: '#b4472c',
    modes: { sale: true, rent: true },
    plan: 'scale',
    status: 'active',
    isDemo: true,
    socialWhatsapp: '+2348134990495',   // the platform owner's, for testing the WhatsApp link
    createdAt: '2025-01-20T09:00:00Z',
    currency: 'USD',
    heroEyebrow: 'Performance cars · Austin, TX',
    heroTitle: 'Drive it before you buy it',
    heroBlurb: 'Specialist performance cars for sale, and the same cars out on hire by the day. A weekend rental comes off the purchase price if you keep it.',
    highlights: ['Rental credited against purchase', 'Every car PPF-protected and dyno-checked', 'Finance from 7.9% APR'],
    aboutTitle: 'One fleet, two ways to enjoy it',
    aboutBody: 'Most performance cars are bought on a ten-minute test drive and regretted for three years. Ours go out on hire first. Take the Cayman up 360 on a Saturday, and if you buy it we take the rental off the price. It is a slower way to sell cars and a much better way to keep customers.',
    address: '4400 South Congress Ave, Austin TX 78745',
    hours: 'Tue–Sat 10–7 · Sunday by appointment',
    saleTerms: 'Every car comes with a 3-month drivetrain warranty and a full PPI report. Swaps considered.',
    rentalTerms: 'Minimum age 25 for anything over 400 hp. 150 miles per day included, $1.20 per mile after. Track use is not permitted.',
    financeEnabled: true,
    financeApr: 7.9,
    financeDepositPct: 15,
    financeTerms: [36, 48, 60, 72],
    rentalDeposit: 1500,
    rentalMinDays: 2,
    rentalMinAge: 25,
    rentalMileage: 150,
    rentalInsurance: false,
    acceptDeposit: true,
    acceptFull: true,
    depositPct: 10,
    reserveHoldHours: 72,
    reserveRefundable: true,
    testDrives: true,
    partExchange: true,
    rentalExcess: 5000,
    rentalFuelPolicy: 'Full to full. It leaves brimmed and we ask for the same back.',
    rentalCancelHours: 48,
  },
];

export const VEHICLES = [
  // ── Northgate Motors — sales only ───────────────────────────────────────
  vehicle({ id: 'v_001', dealershipId: 'dl_northgate', name: 'Volkswagen Golf GTI', brand: 'Volkswagen',
    year: 2021, bodyType: 'Hatchback', price: 24500, mileage: 28400, seats: 5, stock: 3,
    images: [img(1), img(2)], featured: true,
    features: ['Adaptive cruise', 'Heated seats', 'Apple CarPlay', 'Parking sensors'],
    description: 'Two owners from new, full service history, and the desirable Performance Pack with the limited-slip differential.' }),
  vehicle({ id: 'v_002', dealershipId: 'dl_northgate', name: 'BMW 3 Series 320d', brand: 'BMW',
    year: 2020, bodyType: 'Saloon', price: 21900, mileage: 41200, fuelType: 'Diesel', stock: 2,
    images: [img(3), img(4)],
    features: ['Leather interior', 'Navigation', 'Reversing camera', 'LED headlights'],
    description: 'M Sport trim in Mineral Grey. Recent major service, four matching tyres, MOT until next spring.' }),
  vehicle({ id: 'v_003', dealershipId: 'dl_northgate', name: 'Toyota Corolla Hybrid', brand: 'Toyota',
    year: 2022, bodyType: 'Hatchback', price: 19750, mileage: 16800, fuelType: 'Hybrid', stock: 1,
    highDemand: true, images: [img(5), img(6)],
    features: ['Lane assist', 'Wireless charging', 'Rear camera', 'Keyless entry'],
    description: 'One owner, balance of Toyota warranty remaining, and genuinely 60+ mpg on a normal commute.' }),
  vehicle({ id: 'v_004', dealershipId: 'dl_northgate', name: 'Ford Puma ST-Line', brand: 'Ford',
    year: 2021, bodyType: 'SUV', price: 17400, mileage: 33100, stock: 4,
    images: [img(7), img(8)],
    features: ['Digital dash', 'Mega-box boot', 'Cruise control', 'Climate control'],
    description: 'The small SUV that actually drives well. Great condition inside, one tiny stone chip on the bonnet.' }),
  vehicle({ id: 'v_005', dealershipId: 'dl_northgate', name: 'Audi A4 Avant', brand: 'Audi',
    year: 2019, bodyType: 'Estate', price: 18900, mileage: 52700, fuelType: 'Diesel', stock: 0,
    images: [img(9), img(10)],
    features: ['Virtual cockpit', 'Powered tailgate', 'Bang & Olufsen audio'],
    description: 'Sold to a customer in Harrogate. We usually have a similar Avant in stock, so ask us.' }),
  vehicle({ id: 'v_006', dealershipId: 'dl_northgate', name: 'Honda Jazz', brand: 'Honda',
    year: 2022, bodyType: 'Hatchback', price: 15200, mileage: 12400, fuelType: 'Hybrid', stock: 2,
    images: [img(11), img(12)],
    features: ['Magic seats', 'Adaptive cruise', 'Bluetooth', 'Rear camera'],
    description: 'Low mileage, immaculate, and the most usable interior of any small car on sale.' }),

  // ── Verde Rentals — rentals only ────────────────────────────────────────
  vehicle({ id: 'v_101', dealershipId: 'dl_verde', name: 'Tesla Model 3', brand: 'Tesla',
    year: 2023, bodyType: 'Saloon', dailyRate: 79, mileage: 21000, fuelType: 'Electric', stock: 5,
    images: [img(13), img(14)], featured: true,
    features: ['Autopilot', 'Supercharger access', 'Glass roof', '480 km range'],
    description: 'Our most-booked car. Comes charged, with a Supercharger card in the glovebox.' }),
  vehicle({ id: 'v_102', dealershipId: 'dl_verde', name: 'Renault Zoe', brand: 'Renault',
    year: 2022, bodyType: 'Hatchback', dailyRate: 42, mileage: 18600, fuelType: 'Electric', stock: 6,
    images: [img(15), img(16)],
    features: ['City-sized', 'Fast charge', 'CarPlay', 'Free city parking'],
    description: 'Perfect for Lisbon: small enough for the old town, and it parks free in the blue zones.' }),
  vehicle({ id: 'v_103', dealershipId: 'dl_verde', name: 'Toyota RAV4 Hybrid', brand: 'Toyota',
    year: 2023, bodyType: 'SUV', dailyRate: 88, mileage: 24300, fuelType: 'Hybrid', seats: 5, stock: 3,
    highDemand: true, images: [img(17), img(18)],
    features: ['All-wheel drive', 'Roof rails', 'Large boot', 'Tow bar'],
    description: 'The one people take up the coast. Books out most summer weekends, reserve early.' }),
  vehicle({ id: 'v_104', dealershipId: 'dl_verde', name: 'Fiat 500e', brand: 'Fiat',
    year: 2023, bodyType: 'Compact', dailyRate: 38, mileage: 9800, fuelType: 'Electric', seats: 4, stock: 4,
    images: [img(19), img(20)],
    features: ['Convertible roof', 'City mode', 'CarPlay', 'Compact'],
    description: 'Cheerful, tiny, and the roof folds back. Two suitcases maximum, but you will not care.' }),
  vehicle({ id: 'v_105', dealershipId: 'dl_verde', name: 'Volkswagen ID. Buzz', brand: 'Volkswagen',
    year: 2024, bodyType: 'Van', dailyRate: 135, mileage: 6200, fuelType: 'Electric', seats: 7, stock: 1,
    highDemand: true, images: [img(21), img(22)],
    features: ['Seven seats', 'Sliding doors', 'Huge boot', 'Panoramic roof'],
    description: 'Group trips and surf runs. One in the fleet, so it goes quickly.' }),
  vehicle({ id: 'v_106', dealershipId: 'dl_verde', name: 'Peugeot e-2008', brand: 'Peugeot',
    year: 2022, bodyType: 'SUV', dailyRate: 58, mileage: 31400, fuelType: 'Electric', stock: 0,
    images: [img(23), img(24)],
    features: ['i-Cockpit', 'Rear camera', 'Lane assist'],
    description: 'Currently out on a long-term booking. Back in the fleet next month.' }),

  // ── Apex Performance — sale and rent ────────────────────────────────────
  vehicle({ id: 'v_201', dealershipId: 'dl_apex', name: 'Porsche 718 Cayman', brand: 'Porsche',
    year: 2022, bodyType: 'Coupe', price: 68900, dailyRate: 295, mileage: 11200, seats: 2, stock: 1,
    highDemand: true, featured: true, images: [img(25), img(26)],
    features: ['PASM suspension', 'Sport Chrono', 'Bose audio', 'Manual gearbox'],
    description: 'Six-speed manual in Racing Yellow. Take it for a weekend before you commit. Most people commit.' }),
  vehicle({ id: 'v_202', dealershipId: 'dl_apex', name: 'Ford Mustang GT', brand: 'Ford',
    year: 2021, bodyType: 'Muscle', price: 44500, dailyRate: 189, mileage: 19800, seats: 4, stock: 2,
    images: [img(27), img(28)],
    features: ['5.0 V8', 'Active exhaust', 'Recaro seats', 'Launch control'],
    description: 'The V8, the loud exhaust, and a rear axle that will happily step out. Insurance sold separately.' }),
  vehicle({ id: 'v_203', dealershipId: 'dl_apex', name: 'BMW M2 Competition', brand: 'BMW',
    year: 2021, bodyType: 'Coupe', price: 56200, dailyRate: 235, mileage: 14600, seats: 4, stock: 1,
    images: [img(29), img(30)],
    features: ['S55 twin-turbo', 'Adaptive M suspension', 'Carbon interior', 'Harman Kardon'],
    description: 'Arguably the last of the properly small, properly quick M cars. Full BMW service history.' }),
  vehicle({ id: 'v_204', dealershipId: 'dl_apex', name: 'Chevrolet Corvette C8', brand: 'Chevrolet',
    year: 2023, bodyType: 'Sports', price: 82400, dailyRate: 340, mileage: 7400, seats: 2, stock: 1,
    highDemand: true, images: [img(31), img(32)],
    features: ['Mid-engine V8', 'Magnetic ride', 'Removable roof', 'Performance data recorder'],
    description: 'Mid-engine, 495 hp, and it still has a boot at each end. Our most requested weekend car.' }),
  vehicle({ id: 'v_205', dealershipId: 'dl_apex', name: 'Subaru WRX STI', brand: 'Subaru',
    year: 2019, bodyType: 'Saloon', price: 32800, mileage: 38900, seats: 5, stock: 1,
    images: [img(33), img(34)],
    features: ['Symmetrical AWD', 'Brembo brakes', 'Recaro seats', 'Short shifter'],
    description: 'Unmodified, which is rarer than it sounds. Sale only. We do not rent these out any more.' }),
  vehicle({ id: 'v_206', dealershipId: 'dl_apex', name: 'Audi RS3 Sportback', brand: 'Audi',
    year: 2023, bodyType: 'Hatchback', price: 61500, dailyRate: 215, mileage: 8900, stock: 0,
    images: [img(35), img(36)],
    features: ['Five-cylinder turbo', 'RS Torque Splitter', 'Matrix LEDs'],
    description: 'Sold last week. We take similar cars in regularly. Join the list and we will call you.' }),
];

/** Historic orders/bookings so the dealer dashboard has something to show. */
const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
const plus = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export const ORDERS = [
  { id: 'o_1', dealershipId: 'dl_northgate', vehicleId: 'v_005', vehicleName: 'Audi A4 Avant',
    customerName: 'Priya Raman', customerEmail: 'priya.r@example.com', amount: 18900,
    status: 'completed', createdAt: ago(9) },
  { id: 'o_2', dealershipId: 'dl_northgate', vehicleId: 'v_002', vehicleName: 'BMW 3 Series 320d',
    customerName: 'Tom Whitfield', customerEmail: 't.whitfield@example.com', amount: 21900,
    status: 'pending', createdAt: ago(2) },
  { id: 'o_3', dealershipId: 'dl_northgate', vehicleId: 'v_001', vehicleName: 'Volkswagen Golf GTI',
    customerName: 'Sara Ahmed', customerEmail: 'sara.ahmed@example.com', amount: 24500,
    status: 'confirmed', createdAt: ago(5) },
  { id: 'o_4', dealershipId: 'dl_apex', vehicleId: 'v_206', vehicleName: 'Audi RS3 Sportback',
    customerName: 'Marcus Bell', customerEmail: 'm.bell@example.com', amount: 61500,
    status: 'completed', createdAt: ago(7) },
  { id: 'o_5', dealershipId: 'dl_apex', vehicleId: 'v_202', vehicleName: 'Ford Mustang GT',
    customerName: 'Dana Cortez', customerEmail: 'dana.c@example.com', amount: 44500,
    status: 'pending', createdAt: ago(1) },
];

export const BOOKINGS = [
  { id: 'b_1', dealershipId: 'dl_verde', vehicleId: 'v_101', vehicleName: 'Tesla Model 3',
    customerName: 'Joana Pires', customerEmail: 'joana.p@example.com',
    from: plus(3), to: plus(7), days: 4, total: 316, status: 'confirmed', createdAt: ago(2) },
  { id: 'b_2', dealershipId: 'dl_verde', vehicleId: 'v_103', vehicleName: 'Toyota RAV4 Hybrid',
    customerName: 'Lukas Meyer', customerEmail: 'l.meyer@example.com',
    from: plus(10), to: plus(14), days: 4, total: 352, status: 'pending', createdAt: ago(1) },
  { id: 'b_3', dealershipId: 'dl_verde', vehicleId: 'v_106', vehicleName: 'Peugeot e-2008',
    customerName: 'Ana Silva', customerEmail: 'ana.silva@example.com',
    from: plus(-4), to: plus(26), days: 30, total: 1740, status: 'active', createdAt: ago(6) },
  { id: 'b_4', dealershipId: 'dl_verde', vehicleId: 'v_102', vehicleName: 'Renault Zoe',
    customerName: 'Ben Oyelaran', customerEmail: 'ben.o@example.com',
    from: plus(-12), to: plus(-9), days: 3, total: 126, status: 'returned', createdAt: ago(14) },
  { id: 'b_5', dealershipId: 'dl_apex', vehicleId: 'v_204', vehicleName: 'Chevrolet Corvette C8',
    customerName: 'Rhea Kapoor', customerEmail: 'rhea.k@example.com',
    from: plus(5), to: plus(7), days: 2, total: 680, status: 'confirmed', createdAt: ago(3) },
];
