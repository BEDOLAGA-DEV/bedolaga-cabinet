/**
 * Логика сугроба на верхнем крае карточки: намело, осыпалось, смахнули.
 * Без canvas и DOM — всё считается на массиве высот, поэтому проверяется тестами.
 *
 * Координаты локальные: x — от левого края поверхности, y = 0 — её верхний край,
 * вниз — плюс. Высоты в CSS-пикселях.
 */

/** Шаг колонок, px. Мельче глазу не нужно: между колонками линия сглаживается. */
export const COLUMN_WIDTH = 4;
/** Круче этого соседние колонки не держатся — снег сползает вниз (px на колонку). */
const MAX_STEP = 1.9;
/** За сколько секунд сугроб набирает ~63 % своей высоты. */
const GROWTH_SECONDS = 24;
/** Сколько секунд смахнутое место остаётся голым, прежде чем снова заметёт. */
const BARE_SECONDS = 2.5;
/** Пока ни одна колонка не ушла от нарисованного дальше, перерисовывать нечего. */
const VISIBLE_CHANGE = 0.15;
/** Столько секунд без видимых перемен — сугроб полон, считать его больше не нужно. */
const SETTLE_SECONDS = 8;

export type RandomSource = () => number;

export interface SnowPile {
  width: number;
  radius: number;
  /** Текущая высота снега в каждой колонке. */
  heights: Float32Array;
  /** До какой высоты заметает каждую колонку — отсюда неровная линия. */
  capacity: Float32Array;
  /** Сколько секунд колонка ещё не принимает снег. */
  bare: Float32Array;
  /** Высоты, которые сейчас нарисованы. */
  drawn: Float32Array;
  /** Форма заметно изменилась — нарисовать заново. */
  dirty: boolean;
  /** Сколько секунд форма не меняется. */
  quiet: number;
  /** Полон: не растёт и не принимает снежинки, пока его не смахнут. */
  settled: boolean;
  waves: Wave[];
}

interface Wave {
  length: number;
  phase: number;
  weight: number;
}

export interface FallenSnow {
  x: number;
  /** Высота над краем, с которой сорвался комок. */
  height: number;
  /** Сколько снега снято в колонке, px. */
  amount: number;
}

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** На сколько край опущен из-за скругления угла. */
export function cornerDrop(x: number, width: number, radius: number): number {
  const fromEdge = Math.min(x, width - x);
  if (fromEdge >= radius) return 0;
  const dx = radius - Math.max(0, fromEdge);
  return radius - Math.sqrt(Math.max(0, radius * radius - dx * dx));
}

function randomWaves(random: RandomSource): Wave[] {
  return [
    { length: 260 + random() * 220, phase: random() * Math.PI * 2, weight: 0.27 },
    { length: 96 + random() * 60, phase: random() * Math.PI * 2, weight: 0.17 },
    { length: 38 + random() * 18, phase: random() * Math.PI * 2, weight: 0.05 },
  ];
}

export function createPile(
  width: number,
  radius: number,
  maxHeight: number,
  random: RandomSource = Math.random,
  waves: Wave[] = randomWaves(random),
): SnowPile {
  const count = Math.max(2, Math.floor(width / COLUMN_WIDTH) + 1);
  const capacity = new Float32Array(count);
  // На скруглении снег не держится: у прямого угла завал короткий, у круглого — по радиусу.
  const slideFrom = radius * 0.3;
  const slideTo = Math.max(10, radius * 1.4);

  for (let i = 0; i < count; i++) {
    const x = i * COLUMN_WIDTH;
    let level = 0.55 + (random() - 0.5) * 0.03;
    for (const { length, phase, weight } of waves) {
      level += Math.sin((x / length) * Math.PI * 2 + phase) * weight;
    }
    const fromEdge = Math.max(0, Math.min(x, width - x));
    const hold = smoothstep(slideFrom, slideTo, fromEdge);
    capacity[i] = Math.min(1, Math.max(0.14, level)) * hold * maxHeight;
  }

  return {
    width,
    radius,
    heights: new Float32Array(count),
    capacity,
    bare: new Float32Array(count),
    drawn: new Float32Array(count),
    dirty: true,
    quiet: 0,
    settled: false,
    waves,
  };
}

/** Новая ширина той же поверхности: наметённое сохраняется, а не начинается с нуля. */
export function resizePile(
  pile: SnowPile,
  width: number,
  radius: number,
  maxHeight: number,
  random: RandomSource = Math.random,
): SnowPile {
  const next = createPile(width, radius, maxHeight, random, pile.waves);
  for (let i = 0; i < next.heights.length; i++) {
    const x = (i * COLUMN_WIDTH * pile.width) / Math.max(1, width);
    next.heights[i] = Math.min(next.capacity[i], heightAt(pile, x));
  }
  return next;
}

export function heightAt(pile: SnowPile, x: number): number {
  if (x < 0 || x > pile.width) return 0;
  const position = x / COLUMN_WIDTH;
  const left = Math.min(pile.heights.length - 1, Math.floor(position));
  const right = Math.min(pile.heights.length - 1, left + 1);
  return pile.heights[left] + (pile.heights[right] - pile.heights[left]) * (position - left);
}

/** Осыпание: лишняя крутизна делится с соседом; что съехало на скругление угла — упало. */
function relax(pile: SnowPile): void {
  const { heights, capacity } = pile;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < heights.length; i++) {
      const difference = heights[i] - heights[i - 1];
      if (Math.abs(difference) <= MAX_STEP) continue;
      const moved = (difference - Math.sign(difference) * MAX_STEP) / 2;
      heights[i] -= moved;
      heights[i - 1] += moved;
    }
  }
  for (let i = 0; i < heights.length; i++) {
    if (capacity[i] === 0) heights[i] = 0;
  }
}

/** Снег идёт `seconds` секунд: заметает до ёмкости и сползает с крутых мест. */
export function growPile(pile: SnowPile, seconds: number): void {
  if (pile.settled) return;
  const { heights, capacity, bare, drawn } = pile;
  const share = 1 - Math.exp(-seconds / GROWTH_SECONDS);
  let waiting = false;
  for (let i = 0; i < heights.length; i++) {
    if (bare[i] > 0) {
      bare[i] = Math.max(0, bare[i] - seconds);
      waiting = true;
      continue;
    }
    heights[i] += (capacity[i] - heights[i]) * share;
  }
  relax(pile);

  if (heights.some((height, i) => Math.abs(height - drawn[i]) > VISIBLE_CHANGE)) pile.dirty = true;
  pile.quiet = waiting || pile.dirty ? 0 : pile.quiet + seconds;
  if (pile.quiet >= SETTLE_SECONDS) pile.settled = true;
}

/** Сразу наметённый сугроб — для устройств, где снег не анимируется. */
export function fillPile(pile: SnowPile): void {
  pile.heights.set(pile.capacity);
  pile.bare.fill(0);
  for (let pass = 0; pass < 4; pass++) relax(pile);
  pile.settled = true;
  pile.dirty = true;
}

/** Текущая форма нарисована. */
export function markDrawn(pile: SnowPile): void {
  pile.drawn.set(pile.heights);
  pile.dirty = false;
}

/** Снежинка легла в точку x: небольшой бугорок, но не выше ёмкости. */
export function landFlake(pile: SnowPile, x: number, size: number): void {
  if (pile.settled) return;
  const center = Math.round(x / COLUMN_WIDTH);
  for (let i = center - 3; i <= center + 3; i++) {
    if (i < 0 || i >= pile.heights.length || pile.bare[i] > 0) continue;
    const added = size * 0.16 * (1 - Math.abs(i - center) / 4);
    if (pile.heights[i] >= pile.capacity[i]) continue;
    pile.heights[i] = Math.min(pile.capacity[i], pile.heights[i] + added);
  }
}

/** Смахнуть снег вокруг x. Возвращает сорванные комки — из них рисуется осыпь. */
export function brushPile(
  pile: SnowPile,
  x: number,
  reach: number,
  random: RandomSource = Math.random,
): FallenSnow[] {
  const fallen: FallenSnow[] = [];
  const first = Math.max(0, Math.ceil((x - reach) / COLUMN_WIDTH));
  const last = Math.min(pile.heights.length - 1, Math.floor((x + reach) / COLUMN_WIDTH));

  for (let i = first; i <= last; i++) {
    const columnX = i * COLUMN_WIDTH;
    const distance = Math.abs(columnX - x) / reach;
    // Рваный край выемки: у каждой колонки своя доля остатка.
    const taken = Math.min(1, (1 - distance * distance) * (1.15 + random() * 0.35));
    if (taken <= 0) continue;
    const height = pile.heights[i];
    const amount = height * taken;
    pile.bare[i] = Math.max(pile.bare[i], BARE_SECONDS * (0.7 + random() * 0.6) * taken);
    if (amount < 0.15) continue;
    pile.heights[i] = height - amount;
    pile.dirty = true;
    pile.settled = false;
    pile.quiet = 0;
    fallen.push({ x: columnX, height, amount });
  }
  return fallen;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Сколько места над поверхностью: сугроб не должен доставать до текста, поля
 * или карточки, которые стоят прямо над ней.
 */
export function headroomAbove(
  surface: Rect,
  obstacles: readonly Rect[],
  maxHeight: number,
): number {
  let room = maxHeight;
  for (const other of obstacles) {
    if (other === surface) continue;
    if (other.right <= surface.left || other.left >= surface.right) continue;
    if (other.top >= surface.top || other.bottom > surface.top + 1) continue;
    room = Math.min(room, surface.top - other.bottom - 1);
  }
  return Math.max(0, room);
}

/**
 * Точки, в которых движение указателя прошло через снег поверхности.
 * Отрезок, а не точка: быстрый взмах даёт редкие события, и снег между ними
 * оставался бы нетронутым.
 */
export function brushPoints(
  surface: Rect,
  snowHeight: number,
  from: { x: number; y: number },
  to: { x: number; y: number },
  reach: number,
): number[] {
  const top = surface.top - snowHeight - 6;
  const bottom = surface.top + 8;
  if (Math.max(from.y, to.y) < top || Math.min(from.y, to.y) > bottom) return [];
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.min(80, Math.max(1, Math.ceil(length / (reach * 0.6))));
  const points: number[] = [];
  // Полосу в десяток пикселей быстрый взмах сверху вниз перескакивает целиком,
  // поэтому берётся участок отрезка внутри полосы, а не только его концы.
  const dy = to.y - from.y;
  let start = 0;
  let end = 1;
  if (dy !== 0) {
    const a = (top - from.y) / dy;
    const b = (bottom - from.y) / dy;
    start = Math.max(0, Math.min(a, b));
    end = Math.min(1, Math.max(a, b));
  }
  for (let i = 0; i <= steps; i++) {
    const t = start + ((end - start) * i) / steps;
    const x = from.x + (to.x - from.x) * t;
    if (x < surface.left - reach || x > surface.right + reach) continue;
    points.push(x - surface.left);
  }
  return points;
}
