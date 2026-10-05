/**
 * Car makers whose logo a card shows, top right of its photo. Each logo is a
 * small transparent PNG in public/brands, fetched only by a card that needs
 * it. A make that isn't listed here shows no logo, and the card is as it was.
 *
 * The logos come from car-logos-dataset (github.com/filippofilip95/
 * car-logos-dataset, MIT; the images are from carlogos.org), except the six
 * makers that changed their logo in 2021-23 (Kia, Peugeot, Renault, Citroën,
 * Dacia, Opel), which are Simple Icons' current outlines. Each was trimmed
 * to its emblem, and an all-dark one turned into the white version the makers
 * use on dark backgrounds. The marks belong to the car makers. They are only
 * there to say what make a car is, never to suggest a maker backs a dealer:
 * if one asks for its logo to come down, delete its line here.
 *
 * `also` lists the other ways dealers type a make, written plain (see plain()).
 */
const MAKES = [
  { file: 'acura', name: 'Acura' },
  { file: 'alfa-romeo', name: 'Alfa Romeo', also: ['alfa'] },
  { file: 'aston-martin', name: 'Aston Martin', also: ['aston'] },
  { file: 'audi', name: 'Audi' },
  { file: 'bentley', name: 'Bentley' },
  { file: 'bmw', name: 'BMW', also: ['bimmer'] },
  { file: 'brabus', name: 'Brabus' },
  { file: 'bugatti', name: 'Bugatti' },
  { file: 'buick', name: 'Buick' },
  { file: 'byd', name: 'BYD' },
  { file: 'cadillac', name: 'Cadillac' },
  { file: 'changan', name: 'Changan', also: ['chang an'] },
  { file: 'chery', name: 'Chery' },
  { file: 'chevrolet', name: 'Chevrolet', also: ['chevy'] },
  { file: 'chrysler', name: 'Chrysler' },
  { file: 'citroen', name: 'Citroën' },
  { file: 'cupra', name: 'Cupra' },
  { file: 'dacia', name: 'Dacia' },
  { file: 'daihatsu', name: 'Daihatsu' },
  { file: 'dodge', name: 'Dodge' },
  { file: 'dongfeng', name: 'Dongfeng', also: ['dong feng'] },
  { file: 'ds', name: 'DS', also: ['ds automobiles'] },
  { file: 'exeed', name: 'Exeed' },
  { file: 'ferrari', name: 'Ferrari' },
  { file: 'fiat', name: 'Fiat' },
  { file: 'ford', name: 'Ford' },
  { file: 'foton', name: 'Foton' },
  { file: 'gac-group', name: 'GAC', also: ['gac motor', 'gac group', 'trumpchi'] },
  { file: 'geely', name: 'Geely' },
  { file: 'genesis', name: 'Genesis' },
  { file: 'gmc', name: 'GMC' },
  { file: 'great-wall', name: 'Great Wall', also: ['gwm', 'great wall motors'] },
  { file: 'haval', name: 'Haval' },
  { file: 'honda', name: 'Honda' },
  { file: 'hongqi', name: 'Hongqi', also: ['hong qi'] },
  { file: 'hummer', name: 'Hummer' },
  { file: 'hyundai', name: 'Hyundai' },
  { file: 'infiniti', name: 'Infiniti', also: ['infinity'] },
  { file: 'isuzu', name: 'Isuzu' },
  { file: 'jac', name: 'JAC', also: ['jac motors'] },
  { file: 'jaguar', name: 'Jaguar' },
  { file: 'jeep', name: 'Jeep' },
  { file: 'jetour', name: 'Jetour' },
  { file: 'kia', name: 'Kia', also: ['kia motors'] },
  { file: 'koenigsegg', name: 'Koenigsegg' },
  { file: 'lamborghini', name: 'Lamborghini', also: ['lambo'] },
  { file: 'land-rover', name: 'Land Rover', also: ['landrover', 'range rover', 'rangerover'] },
  { file: 'lexus', name: 'Lexus' },
  { file: 'lincoln', name: 'Lincoln' },
  { file: 'lotus', name: 'Lotus' },
  { file: 'lucid', name: 'Lucid' },
  { file: 'mahindra', name: 'Mahindra' },
  { file: 'maserati', name: 'Maserati' },
  { file: 'maybach', name: 'Maybach', also: ['mercedes maybach'] },
  { file: 'mazda', name: 'Mazda' },
  { file: 'mclaren', name: 'McLaren', also: ['mc laren'] },
  { file: 'mercedes-benz', name: 'Mercedes-Benz', also: ['mercedes', 'mercedesbenz', 'benz', 'merc', 'mercedes amg', 'amg'] },
  { file: 'mg', name: 'MG', also: ['mg motor'] },
  { file: 'mini', name: 'Mini', also: ['mini cooper'] },
  { file: 'mitsubishi', name: 'Mitsubishi' },
  { file: 'nissan', name: 'Nissan' },
  { file: 'omoda', name: 'Omoda' },
  { file: 'opel', name: 'Opel' },
  { file: 'pagani', name: 'Pagani' },
  { file: 'peugeot', name: 'Peugeot' },
  { file: 'polestar', name: 'Polestar' },
  { file: 'porsche', name: 'Porsche' },
  { file: 'proton', name: 'Proton' },
  { file: 'ram', name: 'Ram', also: ['ram trucks'] },
  { file: 'renault', name: 'Renault' },
  { file: 'rivian', name: 'Rivian' },
  { file: 'rolls-royce', name: 'Rolls-Royce', also: ['rolls', 'rollsroyce'] },
  { file: 'seat', name: 'SEAT' },
  { file: 'skoda', name: 'Škoda' },
  { file: 'smart', name: 'Smart' },
  { file: 'ssangyong', name: 'SsangYong', also: ['ssang yong', 'kgm'] },
  { file: 'subaru', name: 'Subaru' },
  { file: 'suzuki', name: 'Suzuki' },
  { file: 'tata', name: 'Tata', also: ['tata motors'] },
  { file: 'tesla', name: 'Tesla' },
  { file: 'toyota', name: 'Toyota' },
  { file: 'vauxhall', name: 'Vauxhall' },
  { file: 'volkswagen', name: 'Volkswagen', also: ['vw', 'volks wagen'] },
  { file: 'volvo', name: 'Volvo' },
  { file: 'zeekr', name: 'Zeekr' },
];

/** "Mercedes-Benz", "mercedes benz" and "MERCEDES  BENZ" read the same; so do "Citroën" and "citroen". */
export const plain = (s) => String(s ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Longest first, so "mercedes maybach" finds Maybach before "mercedes" finds the star.
const ALIASES = MAKES
  .flatMap((m) => [plain(m.name), ...(m.also || [])].map((alias) => [alias, m]))
  .sort((a, b) => b[0].length - a[0].length);

/** The make a piece of text starts with, as whole words: "Toyota Hilux" is Toyota, "Mercury" is not "merc". */
function findIn(text) {
  const t = plain(text);
  if (!t) return null;
  const hit = ALIASES.find(([alias]) => t === alias || t.startsWith(`${alias} `));
  return hit ? hit[1] : null;
}

/**
 * The car's make and its logo: from the make the dealer typed, or failing
 * that the start of the car's name ("Toyota Hilux GR Sport"). Null when
 * neither is a make listed above.
 */
export function makeOf(vehicle) {
  const make = findIn(vehicle?.brand) || findIn(vehicle?.name);
  return make ? { name: make.name, src: `${process.env.PUBLIC_URL || ''}/brands/${make.file}.png` } : null;
}

export const MAKE_FILES = MAKES.map((m) => m.file);
