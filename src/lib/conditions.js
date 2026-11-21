/**
 * A car's condition, in the words its buyers use.
 *
 * Nigerian buyers sort every car into one of three before anything else:
 * brand new, foreign used (Tokunbo: shipped in after use abroad) or Nigerian
 * used (already driven here, on Nigerian roads and fuel). "Nearly new" and
 * "certified pre-owned" mean nothing on a Lagos stand, so a naira storefront
 * offers the three that do. Everywhere else keeps the usual four.
 *
 * Condition is free text in the database, so a car listed under an older
 * word keeps it; conditionOptions() puts that word back in the list rather
 * than silently changing what the dealer wrote.
 */

export const TOKUNBO = 'Foreign used (Tokunbo)';

export const NIGERIAN_CONDITIONS = ['Brand new', TOKUNBO, 'Nigerian used'];
export const DEFAULT_CONDITIONS = ['Used', 'Nearly new', 'New', 'Certified pre-owned'];

const nigerian = (currency) => String(currency || '').toUpperCase() === 'NGN';

export const conditionsFor = (currency) => (nigerian(currency) ? NIGERIAN_CONDITIONS : DEFAULT_CONDITIONS);

/** What a new listing starts on: Tokunbo is most of what a Nigerian stand sells. */
export const defaultConditionFor = (currency) => (nigerian(currency) ? TOKUNBO : 'Used');

/** The choices for one car, keeping whatever it is already listed as. */
export function conditionOptions(currency, current) {
  const list = conditionsFor(currency);
  return current && !list.includes(current) ? [...list, current] : list;
}

/** A condition short enough for a pill on a listing card. */
export const shortCondition = (c) => (c === TOKUNBO ? 'Tokunbo' : c || '');
