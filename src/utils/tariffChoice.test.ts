import { describe, expect, it } from 'vitest';
import { tariffChoiceFromError } from './tariffChoice';

function errorWith(status: number, detail: unknown) {
  return { isAxiosError: true, response: { status, data: { detail } } };
}

describe('tariffChoiceFromError', () => {
  it('returns the owner subscriptions from 409 tariff_choice_required', () => {
    const subscriptions = [
      { id: 7, end_date: '2027-01-10T00:00:00+00:00' },
      { id: 9, end_date: '2027-02-01T00:00:00+00:00' },
    ];
    const err = errorWith(409, { code: 'tariff_choice_required', message: 'm', subscriptions });
    expect(tariffChoiceFromError(err)).toEqual(subscriptions);
  });

  it('keeps an empty list: the only answer left is a separate copy', () => {
    const err = errorWith(409, { code: 'tariff_choice_required', subscriptions: [] });
    expect(tariffChoiceFromError(err)).toEqual([]);
  });

  it('drops malformed subscription entries', () => {
    const err = errorWith(409, {
      code: 'tariff_choice_required',
      subscriptions: [
        { id: 3, end_date: '2027-01-10' },
        { id: 0, end_date: '2027-01-10' },
        { end_date: '2027-01-10' },
        { id: 1.5, end_date: '2027-01-10' },
        { id: '4', end_date: '2027-01-10' },
        { id: 5 },
        null,
      ],
    });
    expect(tariffChoiceFromError(err)).toEqual([{ id: 3, end_date: '2027-01-10' }]);
  });

  it('is null for other statuses, codes and shapes', () => {
    const body = { code: 'tariff_choice_required', subscriptions: [] };
    expect(tariffChoiceFromError(errorWith(400, body))).toBeNull();
    expect(tariffChoiceFromError(errorWith(409, { ...body, code: 'other' }))).toBeNull();
    expect(
      tariffChoiceFromError(errorWith(409, 'Selected subscription is unavailable')),
    ).toBeNull();
    expect(tariffChoiceFromError(errorWith(409, { code: 'tariff_choice_required' }))).toBeNull();
    expect(tariffChoiceFromError(new Error('x'))).toBeNull();
    expect(tariffChoiceFromError(null)).toBeNull();
    expect(tariffChoiceFromError(undefined)).toBeNull();
  });
});
