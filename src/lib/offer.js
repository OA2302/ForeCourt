/**
 * A vehicle carries two offers — sale and hire — and they are not the same
 * listing. Two of a car on the forecourt and four in the hire fleet is two
 * different numbers; the shots that sell a car are rarely the shots that hire
 * it; and what you write about buying it is not what you write about taking
 * it for a weekend.
 *
 * The hire side gets its own stock, copy, photos and video. Each one falls
 * back to the sale side when the dealer has not bothered to split it, so a
 * listing that wants one set of everything keeps working untouched and
 * separating them stays opt-in.
 */

const filled = (v) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== '');

/** How many units this offer actually has. */
export function stockFor(vehicle, mode = 'sale') {
  const sale = Math.max(0, Number(vehicle?.stock ?? 0));
  if (mode !== 'rent') return sale;
  const hire = vehicle?.rentStock;
  return hire === null || hire === undefined || hire === '' ? sale : Math.max(0, Number(hire));
}

/** The photos this offer shows, in order. */
export const imagesFor = (vehicle, mode = 'sale') =>
  (mode === 'rent' && filled(vehicle?.rentImages) ? vehicle.rentImages : vehicle?.images) || [];

/** The words this offer shows. */
export const descriptionFor = (vehicle, mode = 'sale') =>
  (mode === 'rent' && filled(vehicle?.rentDescription) ? vehicle.rentDescription : vehicle?.description) || '';

/** The walkaround video this offer shows. */
export const videoFor = (vehicle, mode = 'sale') =>
  (mode === 'rent' && filled(vehicle?.rentVideo) ? vehicle.rentVideo : vehicle?.video) || '';
