/** Падающие снежинки и осыпь: движение и бюджет, без canvas. */
import type { RandomSource } from './snowPile';

export interface Flake {
  x: number;
  y: number;
  size: number;
  speed: number;
  swayWidth: number;
  swaySpeed: number;
  phase: number;
  alpha: number;
  /** Проявляется плавно, 0…1: первые снежинки не выскакивают посреди экрана. */
  visibility: number;
  /** Номер рисунка: хлопья разной формы, ближние — размытые, редкие — кристаллы. */
  sprite: number;
  /** Чем снежинку сдуло: указатель разгоняет воздух, порыв быстро стихает. */
  windX: number;
  windY: number;
  angle: number;
  spin: number;
}

export interface Crumb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  /** Остаток жизни, секунды. */
  life: number;
}

const GRAVITY = 260;
/** Рисунки 0…CLUMPS-1 — хлопья, затем размытое ближнее, затем кристалл. */
export const CLUMPS = 4;
export const BLURRED = CLUMPS;
export const CRYSTAL = CLUMPS + 1;

export function flakeBudget(
  width: number,
  height: number,
  device: { compact: boolean; weak: boolean },
): number {
  const perPixel = device.compact ? 1 / 8000 : 1 / 14000;
  const count = Math.min(device.compact ? 42 : 105, width * height * perPixel);
  return Math.max(10, Math.round(device.weak ? count * 0.55 : count));
}

export function createFlake(
  width: number,
  height: number,
  anywhere: boolean,
  random: RandomSource = Math.random,
): Flake {
  // Мелких много, крупных единицы — так снег читается как глубина, а не как сетка точек.
  const depth = random() ** 1.9;
  const size = 2.2 + depth * 5.6;
  const kind = random();
  let sprite = Math.min(CLUMPS - 1, Math.floor(random() * CLUMPS));
  if (size > 5.6) sprite = BLURRED;
  else if (size > 2.8 && kind > 0.72) sprite = CRYSTAL;
  return {
    x: random() * width,
    y: anywhere ? random() * height : -8 - random() * 24,
    size,
    speed: 24 + depth * 46 + random() * 12,
    swayWidth: 8 + random() * 18,
    swaySpeed: 0.35 + random() * 0.5,
    phase: random() * Math.PI * 2,
    alpha: sprite === BLURRED ? 0.85 : 0.72 + random() * 0.26,
    visibility: anywhere ? 0 : 1,
    sprite,
    windX: 0,
    windY: 0,
    angle: random() * Math.PI,
    spin: (random() - 0.5) * 0.5,
  };
}

/** Сдвигает снежинку. Боковой снос — производная качания, без накопления ошибки. */
export function moveFlake(flake: Flake, seconds: number, width: number): void {
  flake.phase += flake.swaySpeed * seconds;
  const calm = Math.exp(-2.4 * seconds);
  flake.windX *= calm;
  flake.windY *= calm;
  flake.x += (Math.cos(flake.phase) * flake.swayWidth * flake.swaySpeed + flake.windX) * seconds;
  flake.y += (flake.speed + flake.windY) * seconds;
  flake.visibility = Math.min(1, flake.visibility + seconds * 1.5);
  flake.angle += flake.spin * seconds;
  if (flake.x < -8) flake.x += width + 16;
  else if (flake.x > width + 8) flake.x -= width + 16;
}

const GUST_REACH = 90;

/** Указатель пронёсся рядом: снежинки увлекает следом, ближние — сильнее. */
export function blowFlake(flake: Flake, x: number, y: number, vx: number, vy: number): void {
  const distance = Math.hypot(flake.x - x, flake.y - y);
  if (distance > GUST_REACH) return;
  const share = (1 - distance / GUST_REACH) * 0.3;
  flake.windX = Math.max(-260, Math.min(260, flake.windX + vx * share));
  flake.windY = Math.max(-200, Math.min(200, flake.windY + vy * share));
}

export function createCrumb(
  x: number,
  y: number,
  push: number,
  random: RandomSource = Math.random,
): Crumb {
  return {
    x: x + (random() - 0.5) * 5,
    y,
    vx: push * (0.4 + random() * 0.6) + (random() - 0.5) * 36,
    vy: -random() * 38,
    size: 0.8 + random() * 1.7,
    life: 0.55 + random() * 0.45,
  };
}

/** Возвращает false, когда комок растаял. */
export function moveCrumb(crumb: Crumb, seconds: number): boolean {
  crumb.life -= seconds;
  crumb.vy += GRAVITY * seconds;
  crumb.vx *= Math.exp(-2.2 * seconds);
  crumb.x += crumb.vx * seconds;
  crumb.y += crumb.vy * seconds;
  return crumb.life > 0;
}
