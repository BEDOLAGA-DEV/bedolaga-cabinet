// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ru' } }),
}));

import { DateTimeField } from './DateTimeField';

const setup = (value: string, onChange = vi.fn(), disabled = false) => {
  render(
    <DateTimeField
      value={value}
      onChange={onChange}
      label="Эфир"
      placeholder="Дата"
      timeLabel="время"
      defaultTime="20:00"
      disabled={disabled}
    />,
  );
  return onChange;
};
const time = () => screen.getByLabelText('Эфир: время') as HTMLInputElement;

describe('DateTimeField', () => {
  afterEach(cleanup);

  it('пустое поле показывает подсказку, а время ждёт выбора даты', () => {
    setup('');
    expect(screen.getByLabelText('Эфир: Дата')).toBeTruthy();
    expect(time().disabled).toBe(true);
  });

  it('выбор даты подставляет время по умолчанию', () => {
    const onChange = setup('');
    fireEvent.click(screen.getByLabelText('Эфир: Дата'));
    fireEvent.click(screen.getAllByText('15')[0]);
    expect(onChange.mock.calls[0][0]).toMatch(/^\d{4}-\d{2}-15T20:00$/);
  });

  it('смена времени сохраняет дату', () => {
    const onChange = setup('2026-12-30T18:30');
    expect(time().value).toBe('18:30');
    fireEvent.change(time(), { target: { value: '21:15' } });
    expect(onChange).toHaveBeenCalledWith('2026-12-30T21:15');
  });

  it('закрытое поле не меняется', () => {
    setup('2026-12-30T18:30', vi.fn(), true);
    expect(time().disabled).toBe(true);
    expect((screen.getByLabelText('Эфир: 30.12.2026') as HTMLButtonElement).disabled).toBe(true);
  });
});
