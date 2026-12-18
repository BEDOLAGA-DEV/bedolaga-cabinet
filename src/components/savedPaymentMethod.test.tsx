// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { SavedCard } from '@/types';
import { SavedMethodLabel } from './SavedPaymentMethod';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => `t:${key}` }),
}));

afterEach(cleanup);

const method = (method_type: string, title: string | null = null): SavedCard => ({
  id: 1,
  method_type,
  title,
  card_last4: null,
  card_type: null,
  created_at: '2026-12-01T00:00:00Z',
});

it.each([
  ['sbp', null, 't:balance.sbpLabel'],
  ['sbp', 'Т-Банк', 't:balance.sbpLabel · Т-Банк'],
  ['yoo_money', null, 't:balance.yooMoneyLabel'],
  ['sberbank', null, 'SberPay'],
])('подписывает сохранённый способ %s через локали', (kind, title, expected) => {
  render(<span data-testid="label">{<SavedMethodLabel method={method(kind, title)} />}</span>);
  expect(screen.getByTestId('label').textContent).toBe(expected);
});
