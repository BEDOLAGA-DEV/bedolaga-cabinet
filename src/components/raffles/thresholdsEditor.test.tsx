// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseThresholdRows, type ThresholdRow } from '@/utils/raffle';
import { newThresholdRow, ThresholdsEditor } from './ThresholdsEditor';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && 'n' in opts ? `${key}#${opts.n}` : key,
  }),
}));

let latest: ThresholdRow[] = [];

function Harness({ initial }: { initial: ThresholdRow[] }) {
  const [rows, setRows] = useState(initial);
  latest = rows;
  const { errors } = parseThresholdRows(rows);
  return <ThresholdsEditor rows={rows} onChange={setRows} errors={errors} />;
}

describe('редактор порогов', () => {
  afterEach(() => cleanup());

  it('добавляет, меняет и удаляет пороги', () => {
    render(<Harness initial={[newThresholdRow('500', '2'), newThresholdRow('1000', '5')]} />);

    fireEvent.click(screen.getByText('admin.raffles.thresholds.add'));
    expect(latest).toHaveLength(3);
    fireEvent.change(screen.getByLabelText('admin.raffles.thresholds.amountRow#3'), {
      target: { value: '2000' },
    });
    fireEvent.change(screen.getByLabelText('admin.raffles.thresholds.ticketsRow#3'), {
      target: { value: '12' },
    });
    fireEvent.change(screen.getByLabelText('admin.raffles.thresholds.ticketsRow#1'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByLabelText('admin.raffles.thresholds.remove#2'));

    expect(parseThresholdRows(latest)).toEqual({
      items: [
        { min_amount_kopeks: 50000, tickets: 3 },
        { min_amount_kopeks: 200000, tickets: 12 },
      ],
      errors: {},
    });
  });

  it('показывает ошибку у повторной суммы', () => {
    render(<Harness initial={[newThresholdRow('500', '2'), newThresholdRow('500', '4')]} />);
    expect(screen.getByRole('alert').textContent).toBe('admin.raffles.thresholds.error.duplicate');
  });

  it('в режиме только чтения нет кнопок изменения', () => {
    render(<ThresholdsEditor rows={[newThresholdRow('500', '2')]} onChange={() => {}} disabled />);
    expect(screen.queryByText('admin.raffles.thresholds.add')).toBeNull();
    expect(screen.queryByLabelText('admin.raffles.thresholds.remove#1')).toBeNull();
  });
});
