// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CountUpText, resetCountUp } from './CountUpText';

describe('CountUpText', () => {
  beforeEach(() => {
    resetCountUp();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('считает от нуля до значения, слово не меняется', () => {
    const { container } = render(<CountUpText text="23 дня" value={23} />);
    expect(container.textContent).toContain('0 дня');
    act(() => vi.advanceTimersByTime(1000));
    expect(container.textContent).toBe('23 дня');
  });

  it('второй раз за открытие показывает число сразу', () => {
    const first = render(<CountUpText text="23 дня" value={23} />);
    act(() => vi.advanceTimersByTime(1000));
    first.unmount();
    const { container } = render(<CountUpText text="23 дня" value={23} />);
    expect(container.textContent).toBe('23 дня');
  });

  it('строка без числа выводится как есть', () => {
    const { container } = render(<CountUpText text="Нет подписки" value={5} />);
    expect(container.textContent).toBe('Нет подписки');
  });
});
