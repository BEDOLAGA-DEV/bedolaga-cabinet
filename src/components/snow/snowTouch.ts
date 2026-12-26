/** Палец на снегу: катит его, поднимает или листает страницу — решается по первому движению. */
import type { Point } from './snowBalls';

/** Столько палец лежит на снегу, чтобы зачерпнуть горсть. */
export const SCOOP_AFTER_MS = 180;
/** Ком в руке виден над пальцем, а не под ним. */
const FINGER_LIFT = 34;
const DECIDE = 6;
/** Подняли палец настолько — скатанный снег уже в руке. */
const PICK_UP = 40;

/** У самого снега рука загребает его, выше — держит ком над пальцем. */
export function heldAt(fingerY: number, line: number | null): number {
  const above = fingerY - FINGER_LIFT;
  if (line === null) return above;
  const away = Math.min(1, Math.max(0, (Math.abs(fingerY - line) - 16) / 36));
  return line + (above - line) * away;
}

export type TouchMode = 'wait' | 'roll' | 'hold' | 'scroll';

/** Чем стало касание после сдвига от точки, где палец лёг. */
export function nextTouchMode(mode: TouchMode, from: Point, to: Point): TouchMode {
  const across = Math.abs(to.x - from.x);
  const along = Math.abs(to.y - from.y);
  if (mode === 'wait') {
    if (Math.max(across, along) < DECIDE) return 'wait';
    return across > along ? 'roll' : 'scroll';
  }
  if (mode === 'roll' && from.y - to.y > PICK_UP) return 'hold';
  return mode;
}

/** Не даёт браузеру листать страницу и открывать меню, пока палец занят снегом. */
export function keepFromBrowser(element: HTMLElement, busy: () => boolean): void {
  element.style.setProperty('-webkit-touch-callout', 'none');
  element.style.setProperty('-webkit-user-select', 'none');
  element.style.userSelect = 'none';
  element.addEventListener(
    'touchmove',
    (event) => {
      if (event.cancelable && busy()) event.preventDefault();
    },
    { passive: false },
  );
  element.addEventListener('contextmenu', (event) => {
    if (busy()) event.preventDefault();
  });
}
