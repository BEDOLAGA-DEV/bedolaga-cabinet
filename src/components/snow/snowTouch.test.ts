import { describe, expect, it } from 'vitest';
import { heldAt, nextTouchMode } from './snowTouch';

const from = { x: 100, y: 200 };

describe('палец на снегу', () => {
  it('вбок — катит снег, вверх — листает страницу, стоит на месте — ждёт', () => {
    expect(nextTouchMode('wait', from, { x: 103, y: 202 })).toBe('wait');
    expect(nextTouchMode('wait', from, { x: 112, y: 205 })).toBe('roll');
    expect(nextTouchMode('wait', from, { x: 103, y: 188 })).toBe('scroll');
  });

  it('дрогнул — катит дальше, поднялся — скатанное уже в руке', () => {
    expect(nextTouchMode('roll', from, { x: 200, y: 180 })).toBe('roll');
    expect(nextTouchMode('roll', from, { x: 200, y: 150 })).toBe('hold');
  });

  it('страница поехала — снег до конца касания не трогает', () => {
    expect(nextTouchMode('scroll', from, { x: 200, y: 200 })).toBe('scroll');
  });

  it('у снега рука загребает его, выше ком держится над пальцем', () => {
    expect(heldAt(205, 200)).toBe(200);
    expect(heldAt(120, 200)).toBeLessThan(100);
    expect(heldAt(120, null)).toBeLessThan(100);
  });
});
