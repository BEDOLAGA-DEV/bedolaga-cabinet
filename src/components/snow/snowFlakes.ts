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
  /** Плавное приглушение над карточками и текстом, 0…1. */
  visibility: number;
  /** Крупные рисуются шестилучевым кристаллом, мелкие — мягкой точкой. */
  crystal: boolean;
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

export function flakeBudget(
  width: number,
  height: number,
  device: { compact: boolean; weak: boolean },
): number {
  const perPixel = device.compact ? 1 / 6000 : 1 / 11000;
  const count = Math.min(device.compact ? 64 : 150, width * height * perPixel);
  return Math.max(14, Math.round(device.weak ? count * 0.55 : count));
}

export function createFlake(
  width: number,
  height: number,
  anywhere: boolean,
  random: RandomSource = Math.random,
): Flake {
  // Мелких много, крупных единицы — так снег читается как глубина, а не как сетка точек.
  const depth = random() ** 2.4;
  const size = 1.1 + depth * 3.6;
  return {
    x: random() * width,
    y: anywhere ? random() * height : -8 - random() * 24,
    size,
    speed: 17 + depth * 26 + random() * 9,
    swayWidth: 5 + random() * 13,
    swaySpeed: 0.35 + random() * 0.5,
    phase: random() * Math.PI * 2,
    alpha: 0.5 + depth * 0.35 + random() * 0.12,
    visibility: anywhere ? 0 : 1,
    crystal: size > 3.2,
    angle: random() * Math.PI,
    spin: (random() - 0.5) * 0.5,
  };
}

/** Сдвигает снежинку. Боковой снос — производная качания, без накопления ошибки. */
export function moveFlake(flake: Flake, seconds: number, width: number): void {
  flake.phase += flake.swaySpeed * seconds;
  flake.x += Math.cos(flake.phase) * flake.swayWidth * flake.swaySpeed * seconds;
  flake.y += flake.speed * seconds;
  flake.angle += flake.spin * seconds;
  if (flake.x < -8) flake.x += width + 16;
  else if (flake.x > width + 8) flake.x -= width + 16;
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
