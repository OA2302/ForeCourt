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

export const PLANS = {
  starter: { id: 'starter', name: 'Starter', price: 49, listings: 25, seats: 2,
    features: ['Up to 25 listings', 'Hosted storefront', 'Sales enquiries', 'Email support'] },
  growth: { id: 'growth', name: 'Growth', price: 149, listings: 150, seats: 8,
    features: ['Up to 150 listings', 'Rentals + sales', 'Custom domain', 'Booking calendar', 'Priority support'] },
  scale: { id: 'scale', name: 'Scale', price: 399, listings: Infinity, seats: Infinity,
    features: ['Unlimited listings', 'Multi-location', 'API access', 'Dedicated manager', 'Custom contracts'] },
};

const vehicle = (o) => ({
  transmission: 'Automatic', fuelType: 'Petrol', seats: 5,
  stock: 1, highDemand: false, featured: false, status: 'listed',
  features: [], ...o,
});

export const DEALERSHIPS = [
  {
    id: 'dl_northgate',
    slug: 'northgate-motors',
    name: 'Northgate Motors',
    tagline: 'Family-run since 1994. Every car inspected, every price on the window.',
    city: 'Leeds, UK',
    email: 'sales@northgatemotors.example',
    phone: '+44 113 496 0182',
    logo: '🏁',
    accent: '#1f6feb',
    modes: { sale: true, rent: false },
    plan: 'growth',
    status: 'active',
    createdAt: '2024-03-11T09:00:00Z',
  },
  {
    id: 'dl_verde',
    slug: 'verde-rentals',
    name: 'Verde Rentals',
    tagline: 'Electric and hybrid rentals by the day. Pick up in the city, drop off anywhere.',
    city: 'Lisbon, PT',
    email: 'hello@verderentals.example',
    phone: '+351 21 040 7788',
    logo: '🌿',
    accent: '#0f8a5f',
    modes: { sale: false, rent: true },
    plan: 'growth',
    status: 'active',
    createdAt: '2024-09-02T09:00:00Z',
  },
  {
    id: 'dl_apex',
    slug: 'apex-performance',
    name: 'Apex Performance',
    tagline: 'Specialist performance cars. Buy outright, or take one for the weekend first.',
    city: 'Austin, TX',
    email: 'desk@apexperformance.example',
    phone: '+1 512 555 0140',
    logo: '⚡',
    accent: '#b4472c',
    modes: { sale: true, rent: true },
    plan: 'scale',
    status: 'active',
    createdAt: '2025-01-20T09:00:00Z',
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
    description: 'Sold to a customer in Harrogate — we usually have a similar Avant in stock, ask us.' }),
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
    description: 'Perfect for Lisbon — small enough for the old town, and it parks free in the blue zones.' }),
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
    description: 'Six-speed manual in Racing Yellow. Take it for a weekend before you commit — most people commit.' }),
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
    description: 'Unmodified, which is rarer than it sounds. Sale only — we do not rent these out any more.' }),
  vehicle({ id: 'v_206', dealershipId: 'dl_apex', name: 'Audi RS3 Sportback', brand: 'Audi',
    year: 2023, bodyType: 'Hatchback', price: 61500, dailyRate: 215, mileage: 8900, stock: 0,
    images: [img(35), img(36)],
    features: ['Five-cylinder turbo', 'RS Torque Splitter', 'Matrix LEDs'],
    description: 'Sold last week. We take similar cars in regularly — join the list and we will call you.' }),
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
