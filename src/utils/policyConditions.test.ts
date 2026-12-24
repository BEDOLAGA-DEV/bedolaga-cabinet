import { expect, it } from 'vitest';
import { SUPPORTED_POLICY_CONDITIONS, unsupportedConditionKeys } from './policyConditions';

it('offers only the condition keys the backend accepts', () => {
  expect([...SUPPORTED_POLICY_CONDITIONS]).toEqual(['time_range', 'ip_whitelist', 'weekdays']);
  expect(SUPPORTED_POLICY_CONDITIONS).not.toContain('rate_limit');
});

it('lists stored conditions that saving would drop', () => {
  expect(
    unsupportedConditionKeys({ rate_limit: 100, weekdays: [1], time_range: { start: '09:00' } }),
  ).toEqual(['rate_limit']);
  expect(unsupportedConditionKeys({})).toEqual([]);
  expect(unsupportedConditionKeys(undefined)).toEqual([]);
});
