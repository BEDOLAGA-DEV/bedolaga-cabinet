// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DARK_BALL } from './snowBallPaint';
import { SnowHands } from './snowHands';
import { createPile, fillPile } from './snowPile';
import type { Surface } from './surfaceTracker';

const pointer = (type: string, x: number, y: number) =>
  Object.assign(new MouseEvent(type, { clientX: x, clientY: y, button: 0, cancelable: true }), {
    pointerId: 1,
  }) as unknown as PointerEvent;

let layer: HTMLDivElement;
let button: HTMLButtonElement;
let surface: Surface;
let hands: SnowHands;
const clicked = vi.fn();

beforeEach(() => {
  clicked.mockReset();
  document.body.innerHTML = '<button type="button">Оплатить</button><div></div>';
  button = document.querySelector('button') as HTMLButtonElement;
  layer = document.querySelector('div') as HTMLDivElement;
  button.addEventListener('click', clicked);
  document.elementsFromPoint = () => [layer, button, document.body];
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  const pile = createPile(400, 12, 18, () => 0.5);
  fillPile(pile);
  const card = { element: button, radius: 12, left: 0, top: 100, right: 400, bottom: 200 };
  surface = { ...card, scale: 1, pile };
  hands = new SnowHands({
    layer,
    dpr: 1,
    compact: false,
    maxHeight: 18,
    palette: DARK_BALL,
    surfaces: () => [surface],
    onSplash: vi.fn(),
    onChange: vi.fn(),
  });
});

afterEach(() => hands.dispose());

const balls = () => [...layer.querySelectorAll<HTMLElement>('[data-snow-ball]')];

function press(x: number, y: number) {
  const event = pointer('pointerdown', x, y);
  Object.defineProperty(event, 'currentTarget', { value: layer });
  hands.pressPile(event);
}

it('простое нажатие по снегу достаётся кнопке под ним', () => {
  press(200, 98);
  window.dispatchEvent(pointer('pointerup', 201, 98));
  expect(clicked).toHaveBeenCalledTimes(1);
  expect(balls()).toHaveLength(0);
});

it('протащили по снегу — скатался снежок, снега в этом месте нет, кнопка не нажата', () => {
  press(100, 98);
  for (let x = 110; x <= 300; x += 10) window.dispatchEvent(pointer('pointermove', x, 98));
  window.dispatchEvent(pointer('pointerup', 300, 98));
  expect(balls()).toHaveLength(1);
  expect(Number.parseFloat(balls()[0].style.width)).toBeGreaterThan(20);
  expect(surface.pile.heights[50]).toBeLessThan(2);
  expect(clicked).not.toHaveBeenCalled();
});

it('после выхода со страницы ничего не остаётся', () => {
  press(100, 98);
  window.dispatchEvent(pointer('pointermove', 160, 98));
  hands.dispose();
  expect(balls()).toHaveLength(0);
});
