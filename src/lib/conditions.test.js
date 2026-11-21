import {
  conditionsFor, conditionOptions, defaultConditionFor, shortCondition,
  NIGERIAN_CONDITIONS, DEFAULT_CONDITIONS, TOKUNBO,
} from './conditions';

test('a naira storefront gets the three Nigerian conditions', () => {
  expect(conditionsFor('NGN')).toEqual(['Brand new', 'Foreign used (Tokunbo)', 'Nigerian used']);
  expect(conditionsFor('ngn')).toBe(NIGERIAN_CONDITIONS);
});

test('other currencies keep the usual list', () => {
  expect(conditionsFor('GBP')).toBe(DEFAULT_CONDITIONS);
  expect(conditionsFor(undefined)).toBe(DEFAULT_CONDITIONS);
});

test('a new naira listing starts as Tokunbo', () => {
  expect(defaultConditionFor('NGN')).toBe(TOKUNBO);
  expect(defaultConditionFor('USD')).toBe('Used');
});

test('a car keeps the word it was already listed under', () => {
  expect(conditionOptions('NGN', 'Used')).toEqual([...NIGERIAN_CONDITIONS, 'Used']);
  expect(conditionOptions('NGN', 'Nigerian used')).toBe(NIGERIAN_CONDITIONS);
  expect(conditionOptions('NGN', '')).toBe(NIGERIAN_CONDITIONS);
});

test('Tokunbo is shortened for listing cards', () => {
  expect(shortCondition(TOKUNBO)).toBe('Tokunbo');
  expect(shortCondition('Brand new')).toBe('Brand new');
  expect(shortCondition(null)).toBe('');
});
