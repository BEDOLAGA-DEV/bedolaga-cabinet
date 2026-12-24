/** Летящий снег: снежинки, порывы за указателем и комочки. Без canvas. */
import type { Bit, Burst, Shelf } from './snowBalls';
import { clamp, type RandomSource } from './snowField';

/** Сколько разных крошек нарисовано. */
export const CHIPS = 8;

export interface Flake {
  x: number;
  y: number;
  /** 0 — далёкая и мелкая, 1 — ближняя. */
  near: number;
  phase: number;
  vx: number;
  vy: number;
  sprite: number;
}

/** Порыв: указатель закрутил воздух, вихрь стихает за секунду. */
export interface Gust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  strength: number;
}

export interface FlakeLook {
  size: number;
  speed: number;
}

export function flakeBudget(
  width: number,
  height: number,
  device: { compact: boolean; weak: boolean; amount?: number },
): number {
  const { compact, weak, amount = 1 } = device;
  const count = Math.min(
    compact ? 60 : 260,
    ((width * height) / (compact ? 7000 : 11000)) * amount,
  );
  return Math.max(12, Math.round(weak ? count * 0.55 : count));
}

export function createFlake(
  width: number,
  height: number,
  anywhere: boolean,
  random: RandomSource = Math.random,
): Flake {
  return {
    x: random() * width,
    y: anywhere ? random() * height : -6 - random() * 20,
    // Мелких много, крупных единицы: так снег читается как глубина.
    near: random() ** 1.6,
    phase: random() * 7,
    vx: 0,
    vy: 0,
    sprite: Math.min(CHIPS - 1, Math.floor(random() * CHIPS)),
  };
}

const GUST_REACH = 105;

function gustAt(gusts: readonly Gust[], x: number, y: number): [number, number] {
  let ax = 0;
  let ay = 0;
  for (const gust of gusts) {
    const dx = x - gust.x;
    const dy = y - gust.y;
    if (Math.abs(dx) > GUST_REACH * 3 || Math.abs(dy) > GUST_REACH * 3) continue;
    const pull = gust.strength * Math.exp(-(dx * dx + dy * dy) / (2 * GUST_REACH ** 2));
    // Воздух не только летит следом, но и закручивается по бокам.
    const curl = (gust.vx * dy - gust.vy * dx) / GUST_REACH ** 2;
    ax += pull * (gust.vx - curl * dy);
    ay += pull * (gust.vy + curl * dx);
  }
  const calm = 0.4 / Math.hypot(1, Math.hypot(ax, ay) / 340);
  return [ax * calm, ay * calm];
}

export function moveFlake(
  flake: Flake,
  seconds: number,
  time: number,
  width: number,
  gusts: readonly Gust[],
  look: FlakeLook,
): void {
  const { near, phase } = flake;
  const [ax, ay] = gustAt(gusts, flake.x, flake.y);
  const catchUp = Math.min(1, (3.5 + near * 2.5) * seconds);
  flake.vx += (ax - flake.vx) * catchUp;
  flake.vy += (ay - flake.vy) * catchUp;
  const pace = 0.3 + phase * 0.04;
  const sway = Math.cos(time * pace + phase) * pace * (7 + near * 12);
  flake.x += (flake.vx + sway) * seconds;
  flake.y = Math.max(-24, flake.y + ((28 + near * 24) * look.speed + flake.vy) * seconds);
  if (flake.x < -6) flake.x += width + 12;
  else if (flake.x > width + 6) flake.x -= width + 12;
}

export const flakeSize = (flake: Flake, look: FlakeLook) => (0.92 + flake.near * 0.63) * look.size;

/** Указатель пролетел из `from` в `to`: добавляет порыв, если движение заметное. */
export function blow(
  gusts: Gust[],
  from: { x: number; y: number; time: number },
  to: { x: number; y: number; time: number },
  most: number,
): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 14) return false;
  const speed = length / (to.time - from.time + 1);
  const power = Math.min(1.25, 0.45 + 0.6 * speed) * Math.min(1, 90 / length) * 3;
  gusts.push({ x: to.x, y: to.y, vx: dx * power, vy: dy * power, strength: 1 });
  if (gusts.length > most) gusts.splice(0, gusts.length - most);
  return true;
}

/** Комочек сорванного снега; bit — глаз, нос или веточка снеговика. */
export interface Crumb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  sprite: number;
  angle: number;
  /** Сколько снега в нём: столько и ляжет на карточку. */
  amount: number;
  bit?: Bit['kind'];
  life: number;
}

/** Сорванный снег копится и отрывается комочками: крупных мало, мелких много. */
export class Crumbs {
  all: Crumb[] = [];
  private waiting = 0;

  constructor(
    private readonly most: number,
    private readonly random: RandomSource = Math.random,
  ) {}

  throw({ amount, x, y, vx, vy, spread, scatter }: Burst): void {
    const { random } = this;
    this.waiting += amount * 0.16;
    while (this.waiting > 0 && this.all.length < this.most) {
      const piece = 2 + random() ** 2 * 13;
      this.waiting -= piece * 1.3;
      const angle = random() * Math.PI * 2;
      const far = Math.sqrt(random());
      const [ox, oy] = [Math.cos(angle) * far, Math.sin(angle) * far];
      this.all.push({
        x: x + ox * spread,
        y: y + oy * spread,
        vx: (vx * (0.5 + random() * 0.6) + ox * scatter) * 0.5,
        vy: (vy * (0.4 + random() * 0.8) + oy * scatter) * 0.5,
        size: Math.sqrt(piece) * 0.75 * (0.8 + random() * 0.45),
        sprite: Math.min(CHIPS - 1, Math.floor(random() * CHIPS)),
        angle,
        amount: piece,
        life: 4,
      });
    }
    this.waiting = Math.min(this.waiting, 0);
  }

  scatter(bits: readonly Bit[]): void {
    for (const { x, y, kind, size } of bits) {
      const push = (this.random() - 0.5) * 160;
      this.all.push({
        ...{ x, y, size, vx: push, vy: -120 - this.random() * 120, bit: kind },
        ...{ sprite: 0, angle: this.random() * 6, amount: 0, life: 1.1 },
      });
    }
  }

  /** Комочки падают и ложатся на карточки; мимо — пролетают вниз. */
  step(
    seconds: number,
    shelves: readonly Shelf[],
    hand: { x: number; y: number; vx: number; vy: number },
  ) {
    this.all = this.all.filter((crumb) => {
      const before = crumb.y;
      const close = Math.max(0, 1 - ((crumb.x - hand.x) ** 2 + (crumb.y - hand.y) ** 2) / 3600) / 2;
      crumb.vx += (hand.vx * close - crumb.vx) * Math.min(1, 1.6 * seconds);
      crumb.vy += ((hand.vy * close - crumb.vy) * 1.6 + 780) * seconds;
      crumb.x += crumb.vx * seconds;
      crumb.y += crumb.vy * seconds;
      crumb.angle += crumb.vx * seconds * 0.02;
      crumb.life -= seconds;
      if (crumb.life <= 0) return false;
      if (crumb.vy <= 0 || crumb.bit) return true;
      for (const { left, top, field } of shelves) {
        const x = crumb.x - left;
        if (!field.has(x)) continue;
        const line = top + field.drop[Math.floor(x)] - field.depthAt(x);
        if (before > line + 1 || crumb.y < line) continue;
        if (field.room > 0) field.heap(crumb.amount * 0.6, clamp(x, 11, field.width - 12), 9);
        return false;
      }
      return true;
    });
  }
}
