/**
 * Комья и снеговики: катятся, набирают снег, стоят друг на друге, рассыпаются и
 * оседают в сугроб. Без canvas и DOM.
 *
 * Координаты — слоя страницы, y вниз; масса — площадь снега, из которого слеплен ком.
 */
import { clamp, type Hollow, type SnowField, smoothstep } from './snowField';

export interface Point {
  x: number;
  y: number;
}

/** Карточка, на которой лежит снег. */
export interface Shelf {
  element: object;
  left: number;
  right: number;
  top: number;
  field: SnowField;
}

export interface Ball extends Point {
  mass: number;
  vx: number;
  vy: number;
  angle: number;
  /** На каком коме стоит. */
  on: Ball | null;
  shelf: Shelf | null;
  grounded: boolean;
  /** Наклон на нижнем коме и его скорость: снеговик качается, а не стоит колом. */
  lean: number;
  spin: number;
  /** Насколько сдвинут от середины нижнего кома; быстро съезжает к нулю. */
  slide: number;
  /** Сколько секунд он голова: лицо появляется не сразу. */
  headTime: number;
  gaze: Point;
  /** Только что скатан: ещё сплющен, 1…0. */
  fresh: number;
  /** Оседает в сугроб, 0…1. */
  melt: number;
  seed: number;
}

export interface Burst extends Point {
  amount: number;
  vx: number;
  vy: number;
  spread: number;
  scatter: number;
}

/** От осевшего снеговика отлетают глаза, нос и веточки. */
export type Bit = Point & { kind: 'coal' | 'carrot' | 'twig'; size: number };

interface Slump {
  balls: Ball[];
  shelf: Shelf;
  x: number;
  reach: number;
  amount: number;
  done: number;
  seconds: number;
}

export interface BallLimits {
  /** Тяжелее ком не бывает: оседает под собственным весом. */
  heaviest: number;
  most: number;
}

const DENSITY = 1.6;
const GRAVITY = 1500;
/** Удар сильнее — ком разбивается. */
const BREAK_SPEED = 470;
/** Просто выпущенный из руки ком переживает падение с такой скоростью. */
const FALL_SPEED = 750;
const ROLLING = 25;
/** Верхние столько пикселей снега ком забирает, по остальному едет сверху. */
const SOFT_TOP = 10;
const TIGHT = 0.88;
const NESTED = 0.81;
/** Слишком большой ком нижний не выдержит. */
const TOP_HEAVY = 1.2;
const TALLEST = 3;
const FACE_AFTER = 0.25;
const SLUMP_SECONDS = 0.9;
/** До такой массы ком в руке растёт, пока им водят по снегу. */
const HELD_MOST = 700;
/** Меньше этого в руке — просто горсть снега. */
const HANDFUL = 20;

export const radiusOf = (ball: { mass: number }) => Math.sqrt(ball.mass / DENSITY / Math.PI);
export const massOf = (radius: number) => radius * radius * Math.PI * DENSITY;
export const hasFace = (ball: Ball) => ball.on !== null && ball.headTime > FACE_AFTER;

/** Ком и всё, на чём он стоит: нижний первым. */
export function standingOn(ball: Ball): Ball[] {
  const chain = [ball];
  for (let next = ball.on; next && !chain.includes(next); next = next.on) chain.unshift(next);
  return chain;
}

export class SnowBalls {
  all: Ball[] = [];
  held: Ball | null = null;
  pushed: Ball | null = null;
  pushWay: 1 | -1 = 1;
  private hand: Point = { x: 0, y: 0 };
  private tug: { stack: Ball[]; from: Point; seconds: number } | null = null;
  private slumps: Slump[] = [];

  constructor(
    private readonly limits: BallLimits,
    private readonly onBurst: (burst: Burst) => void,
    private readonly onBits: (bits: Bit[]) => void = () => {},
  ) {}

  make(at: Point, mass: number, vx = 0): Ball {
    const ball: Ball = {
      ...{ x: at.x, y: at.y, mass, vx, vy: 0, angle: Math.random() * 6 },
      ...{ on: null, shelf: null, grounded: false, lean: 0, spin: 0, slide: 0 },
      ...{ headTime: 0, gaze: { x: 0, y: 0 }, melt: 0, fresh: 0, seed: Math.random() * 6 },
    };
    this.all.push(ball);
    if (this.all.length > this.limits.most) {
      const oldest = this.all.find((one) => one !== ball && one !== this.held && one.melt === 0);
      if (oldest) this.burst(oldest, 0);
    }
    return ball;
  }

  carried(ball: Ball): Ball | undefined {
    return this.all.find((other) => other.on === ball && other.melt === 0);
  }

  near({ x, y }: Point, margin: number): Ball | undefined {
    const gap = (ball: Ball) => Math.hypot(ball.x - x, ball.y - y) - radiusOf(ball);
    return this.all
      .filter((ball) => ball.melt === 0 && gap(ball) < margin)
      .sort((a, b) => gap(a) - gap(b))[0];
  }

  // ── Рука ──────────────────────────────────────────────────────────────

  hold(ball: Ball, at: Point): void {
    this.pushed = null;
    this.hand = at;
    if (this.carried(ball)) {
      // Из-под снеговика ком не вынуть: он качнётся и осядет.
      const top = this.all.find((one) => !this.carried(one) && standingOn(one).includes(ball));
      this.tug = { stack: standingOn(top ?? ball), from: at, seconds: 0 };
      return;
    }
    ball.on = null;
    ball.headTime = 0;
    ball.lean = 0;
    this.held = ball;
  }

  push(ball: Ball, way: 1 | -1): void {
    this.pushed = ball;
    this.pushWay = way;
  }

  drop(): void {
    this.tug = null;
    const { held } = this;
    this.held = null;
    if (held && held.mass < HANDFUL) this.burst(held, 0);
  }

  get busy(): boolean {
    return this.held !== null || this.tug !== null;
  }

  // ── Шаг ───────────────────────────────────────────────────────────────

  step(seconds: number, hand: Point, shelves: readonly Shelf[], width: number, bottom: number) {
    this.hand = hand;
    const steps = Math.max(1, Math.ceil(seconds * 240));
    for (let i = 0; i < steps; i++) {
      for (const ball of [...this.all]) {
        if (!ball.on && ball.melt === 0 && this.all.includes(ball)) {
          this.move(ball, seconds / steps, shelves, width);
        }
      }
      this.swing(seconds / steps);
    }
    this.stepTug(seconds);
    this.stepSnowmen(seconds);
    this.stepSlumps(seconds);
    for (const ball of this.all) ball.fresh *= Math.exp(-7 * seconds);
    for (const ball of this.all.filter(({ y }) => y > bottom + 120)) this.remove(ball);
  }

  private move(ball: Ball, dt: number, shelves: readonly Shelf[], width: number): void {
    const { hand } = this;
    const r = radiusOf(ball);
    const before = { x: ball.x, y: ball.y };
    const held = ball === this.held;
    const pushed = ball === this.pushed;
    const planted = !held && this.carried(ball) !== undefined;

    if (held) {
      const pull = 1700 / (1 + ball.mass / 600);
      const drag = 1.7 * Math.sqrt(pull);
      ball.vx += ((hand.x - ball.x) * pull - ball.vx * drag) * dt;
      ball.vy += ((hand.y - ball.y) * pull - ball.vy * drag) * dt;
    } else if (planted) ball.vx = 0;
    else if (pushed) {
      const pull = 1500 / (1 + ball.mass / 1500);
      const gap = Math.max(0, (hand.x - ball.x) * this.pushWay + r + 3);
      ball.vx += (this.pushWay * gap * pull - ball.vx * 1.8 * Math.sqrt(pull)) * dt;
    } else ball.vx -= ball.vx * 0.5 * dt;
    if (!held) ball.vy += GRAVITY * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    if (ball.x < r || ball.x > width - r) {
      const fast = Math.abs(ball.vx) > BREAK_SPEED;
      ball.x = clamp(ball.x, r, Math.max(r, width - r));
      if (fast && !held) {
        this.burst(ball, 0);
        return;
      }
      ball.vx *= -0.2;
    }

    ball.grounded = false;
    const shelf = this.shelfUnder(ball, before.y, shelves);
    if (shelf && !this.land(ball, shelf, before, dt)) return;
    if (!ball.grounded) ball.shelf = null;
    if (!this.collide(ball, planted)) return;
    ball.angle += (ball.x - before.x) / Math.max(r, 6) / (ball.grounded ? 1 : 6);
  }

  /** Верх карточки — опора только для того, что выше неё: снизу вверх ком проходит. */
  private shelfUnder(ball: Ball, beforeY: number, shelves: readonly Shelf[]): Shelf | null {
    let best: Shelf | null = null;
    for (const shelf of shelves) {
      const x = ball.x - shelf.left;
      if (!shelf.field.has(x)) continue;
      const line = shelf.top + shelf.field.drop[Math.floor(x)];
      if (beforeY > line + 3) continue;
      // Рука увела ком далеко вниз — он снимается с карточки и едет дальше.
      if (ball === this.held && this.hand.y > line + radiusOf(ball) + 36) continue;
      if (!best || shelf.top < best.top) best = shelf;
    }
    return best;
  }

  private land(ball: Ball, shelf: Shelf, before: Point, dt: number): boolean {
    const { field } = shelf;
    const r = radiusOf(ball);
    const x = ball.x - shelf.left;
    const column = Math.floor(x);
    const line = shelf.top + field.drop[column];
    const held = ball === this.held;
    const moved = Math.abs(ball.x - before.x);

    // Горсть в руке растёт, пока ею водят по снегу.
    if (held && ball.mass < HELD_MOST && line - ball.y - r < 14 + field.depth[column]) {
      const reach = 22 + r * 0.4;
      let taken = 0;
      field.around(x, reach, (i) => {
        const share = 1 - ((i - x) / reach) ** 2;
        taken += field.cut(i, field.depth[i] - 60 * dt * share, 0.4);
      });
      // На ходу налипает и то, чего не видно, — как на катящийся ком.
      if (field.depth[column] > 0.5) taken += moved * 1.4 * (1 - ball.mass / HELD_MOST);
      ball.mass += taken;
    }

    const depth = field.depth[column];
    const height = Math.max(0, line - before.y - r);
    // На высокий сугроб ком взбирается, а не проходит его насквозь.
    // Тонкий слой он забирает почти весь, по глубокому едет сверху, чуть проминая.
    const sunk = Math.min(depth * 0.75, SOFT_TOP * 0.75 - 4.5 * smoothstep(SOFT_TOP, 22, depth));
    const low = Math.min(depth - sunk, SOFT_TOP * 0.25);
    const ride = Math.max(low, Math.min(depth - sunk, height + moved * 1.2));
    if (ball.y + r < line - ride) return true;

    ball.y = line - ride - r;
    ball.grounded = true;
    ball.shelf = shelf;
    if (!held) {
      if (Math.abs(ball.vx) > BREAK_SPEED || ball.vy > FALL_SPEED) {
        this.burst(ball, 0.45);
        return false;
      }
      const slope =
        field.drop[Math.min(field.width - 1, column + 1)] - field.drop[Math.max(0, column - 1)];
      ball.vx -= clamp(ball.vx, -90 * dt, 90 * dt);
      if (!this.carried(ball)) ball.vx += slope * 400 * dt;
    }
    if (ball.vy > 0) ball.vy = 0;

    const rolling = Math.abs(ball.vx) > ROLLING;
    let gained = 0;
    field.around(x, r, (i) => {
      const under = line - ball.y - Math.sqrt(Math.max(0, r * r - (i - x) ** 2));
      const height = field.depth[i];
      if (height > SOFT_TOP * 1.3) {
        // Глубокий снег ком не режет, а въезжает на него и снимает по чуть-чуть.
        const share = ((moved * 4) / r) * (1 - ((i - x) / r) ** 2);
        if (rolling) gained += field.cut(i, height - share, 0.2);
      } else if (rolling) gained += field.cut(i, Math.max(0.25, under), 0.45);
      else field.press(i, Math.max(0, under + 1));
    });
    // Пока ком катят, на него налипает и то, чего не видно: он растёт на любом следу.
    if (ball === this.pushed) {
      const ahead = clamp(field.depthAt(x + this.pushWay * (r + 2)) / 7, 0, 1);
      gained += moved * (3 - 2.2 * ahead) * Math.max(0, 1 - (2 * ball.mass) / this.limits.heaviest);
    }
    ball.vx *= ball.mass / (ball.mass + gained);
    ball.mass += gained;
    return true;
  }

  /** false — ком разбился. */
  private collide(ball: Ball, planted: boolean): boolean {
    const held = ball === this.held;
    for (const other of [...this.all]) {
      if (other === ball || other.melt > 0 || standingOn(other).includes(ball)) continue;
      const reach = (radiusOf(ball) + radiusOf(other)) * TIGHT;
      const dx = ball.x - other.x;
      const dy = ball.y - other.y;
      const distance = Math.hypot(dx, dy);
      if (distance >= reach || distance === 0) continue;

      const crash = Math.hypot(ball.vx - other.vx, ball.vy - other.vy);
      if (!held && other !== this.held && crash > BREAK_SPEED) {
        this.burst(other, 0);
        this.burst(ball, 0);
        return false;
      }
      const above = -dy > distance * 0.6;
      if (above && !held && other !== this.held && ball.vy >= 0 && !this.carried(other)) {
        ball.on = other;
        ball.slide = dx;
        ball.spin = clamp(ball.vx / 300, -1.4, 1.4) + 0.5 * Math.sign(dx || 1);
        ball.vx = 0;
        ball.vy = 0;
        ball.grounded = false;
        if (ball === this.pushed) this.pushed = null;
        return true;
      }
      if (above || held) {
        // Кладём ком на ком: он ложится сверху, а не проваливается внутрь.
        ball.x = other.x + (dx / distance) * reach;
        ball.y = other.y + (dy / distance) * reach;
        const into = Math.min(0, (ball.vx * dx + ball.vy * dy) / distance);
        ball.vx -= (into * dx) / distance;
        ball.vy -= (into * dy) / distance;
        continue;
      }
      if (!this.shove(ball, other, reach - distance, planted)) continue;
    }
    return true;
  }

  /** Столкнулись боками на карточке. */
  private shove(ball: Ball, other: Ball, overlap: number, planted: boolean): boolean {
    const side = ball.x < other.x ? -1 : 1;
    const standing = other.on !== null || this.carried(other) !== undefined;
    if (standing && ball === this.pushed) this.pushed = null;
    if (!standing && ball.mass > other.mass * 3 && ball.vx * side < -20) {
      // Большой на ходу подбирает маленький.
      ball.mass = Math.min(this.limits.heaviest, ball.mass + other.mass * 0.9);
      this.onBurst({
        ...{ x: other.x, y: other.y, amount: 14, vx: ball.vx * 0.6, vy: -80 },
        ...{ spread: 4, scatter: 45 },
      });
      this.remove(other);
      return true;
    }
    let share = other.mass / (ball.mass + other.mass);
    if (standing) share = 1;
    if (planted) share = 0;
    const approach = Math.min(0, (ball.vx - other.vx) * side);
    ball.x += side * overlap * share;
    ball.vx -= side * approach * share;
    if (!standing) {
      other.x -= side * overlap * (1 - share);
      other.vx += side * approach * (1 - share);
    }
    return true;
  }

  // ── Снеговики ─────────────────────────────────────────────────────────

  /** Верхние комья держатся за нижние и качаются на них. */
  private swing(dt: number): void {
    const place = (lower: Ball) => {
      const ball = this.carried(lower);
      if (!ball) return;
      const pull = this.tug?.stack.includes(ball)
        ? -Math.tanh((this.hand.x - this.tug.from.x) / 3) * 0.26
        : lower.lean * 0.55 - clamp(lower.vx / 900, -0.2, 0.2);
      ball.spin += ((pull - ball.lean) * 170 - ball.spin * 8) * dt;
      ball.lean = clamp(ball.lean + ball.spin * dt, -0.55, 0.55);
      ball.slide *= Math.exp(-7 * dt);
      const snug = NESTED + (TIGHT - NESTED) * Math.exp(-6 * ball.headTime);
      const reach = (radiusOf(ball) + radiusOf(lower)) * snug;
      ball.x = lower.x + Math.sin(ball.lean) * reach + ball.slide;
      ball.y =
        lower.y - Math.sqrt(Math.max(0, reach * reach - ball.slide ** 2)) * Math.cos(ball.lean);
      ball.vx = lower.vx;
      place(ball);
    };
    for (const ball of this.all) if (!ball.on && ball.melt === 0) place(ball);
  }

  private stepTug(seconds: number): void {
    const { tug, hand } = this;
    if (!tug) return;
    const pulled = Math.hypot(hand.x - tug.from.x, hand.y - tug.from.y) > 3;
    if (pulled || tug.seconds > 0) tug.seconds += seconds;
    if (tug.seconds < 0.09) return;
    this.tug = null;
    this.slump(tug.stack);
  }

  private stepSnowmen(seconds: number): void {
    for (const ball of [...this.all]) {
      if (ball.melt > 0 || !this.all.includes(ball)) continue;
      if (!ball.on) {
        ball.headTime = 0;
        const heavy = ball.mass >= this.limits.heaviest && ball.grounded;
        if (heavy && !this.carried(ball) && ball !== this.held) this.slump([ball]);
        continue;
      }
      if (this.carried(ball)) {
        ball.headTime = 0;
        continue;
      }
      const stack = standingOn(ball);
      if (stack.length > TALLEST || radiusOf(ball) > radiusOf(ball.on) * TOP_HEAVY) {
        this.slump(stack);
        continue;
      }
      if (radiusOf(stack[0]) < 9) continue;
      ball.headTime += seconds;
      // Слишком маленькой голове лицо не поместится: она подрастает.
      ball.mass += Math.max(0, ball.on.mass * 0.45 - ball.mass) * Math.min(1, 7 * seconds);
      const ease = Math.min(1, 9 * seconds);
      ball.gaze.x += (clamp((this.hand.x - ball.x) / 60, -1, 1) - ball.gaze.x) * ease;
      ball.gaze.y += (clamp((this.hand.y - ball.y) / 70, -1, 1) - ball.gaze.y) * ease;
    }
  }

  /** Развалился: комья оседают на месте и превращаются в сугроб. */
  slump(stack: Ball[]): void {
    const { shelf } = stack[0];
    const bits: Bit[] = [];
    for (const ball of stack) {
      if (!hasFace(ball)) continue;
      const r = radiusOf(ball);
      bits.push({ x: ball.x - r * 0.3, y: ball.y - r * 0.3, kind: 'coal', size: r * 0.12 });
      bits.push({ x: ball.x + r * 0.3, y: ball.y - r * 0.3, kind: 'coal', size: r * 0.12 });
      bits.push({ x: ball.x, y: ball.y, kind: 'carrot', size: r * 0.7 });
      const body = ball.on as Ball;
      for (const side of [-1, 1]) {
        const x = body.x + side * radiusOf(body);
        bits.push({ x, y: body.y - 4, kind: 'twig', size: radiusOf(body) * 0.6 });
      }
    }
    if (bits.length > 0) this.onBits(bits);
    if (!shelf) {
      for (const ball of stack) this.burst(ball, 0);
      return;
    }
    const widest = Math.max(...stack.map(radiusOf));
    for (const ball of stack) {
      ball.melt = 0.001;
      if (ball === this.held) this.held = null;
      if (ball === this.pushed) this.pushed = null;
    }
    this.slumps.push({
      ...{ balls: stack, shelf, done: 0, seconds: 0, reach: widest * 3.2 },
      amount: stack.reduce((sum, { mass }) => sum + mass, 0) * 0.55,
      x: stack[0].x - shelf.left,
    });
    for (const side of [-1, 1]) {
      this.onBurst({
        ...{ x: stack[0].x + side * widest * 1.2, y: stack[0].y, amount: widest * 10 },
        ...{ vx: side * 380, vy: -330, spread: 7, scatter: 150 },
      });
    }
  }

  private stepSlumps(seconds: number): void {
    this.slumps = this.slumps.filter((slump) => {
      slump.seconds += seconds;
      const t = Math.min(1, slump.seconds / SLUMP_SECONDS);
      const share = 1 - (1 - t) ** 3;
      slump.shelf.field.heap(slump.amount * (share - slump.done), slump.x, slump.reach);
      slump.done = share;
      const ground = slump.shelf.top;
      for (const ball of slump.balls) {
        ball.melt = Math.max(0.001, share);
        ball.y += (ground - radiusOf(ball) * 0.25 - ball.y) * Math.min(1, seconds * (5 + 16 * t));
      }
      if (t < 1) return true;
      for (const ball of slump.balls) this.remove(ball);
      return false;
    });
  }

  // ── Конец кома ────────────────────────────────────────────────────────

  /** Разбился. `stays` — какая доля осталась кучкой на карточке. */
  burst(ball: Ball, stays: number): void {
    const r = radiusOf(ball);
    const { shelf } = ball;
    if (stays > 0 && shelf) shelf.field.heap(ball.mass * stays, ball.x - shelf.left, r * 2.1);
    this.remove(ball);
    this.onBurst({
      ...{ x: ball.x, y: ball.y, amount: ball.mass * (1 - stays) },
      ...{ vx: ball.vx / 2, vy: -110, spread: r, scatter: 170 },
    });
  }

  private remove(ball: Ball): void {
    this.all = this.all.filter((one) => one !== ball);
    for (const other of this.all) if (other.on === ball) other.on = null;
    if (this.held === ball) this.held = null;
    if (this.pushed === ball) this.pushed = null;
    if (this.tug?.stack.includes(ball)) this.tug = null;
  }

  /** Под лежащими комьями новый снег не нарастает. */
  hollows(field: SnowField): Hollow[] {
    const hollows: Hollow[] = [];
    for (const { shelf, grounded, melt, x, y, mass } of this.all) {
      if (!grounded || melt > 0 || shelf?.field !== field) continue;
      const r = radiusOf({ mass });
      hollows.push({
        x: x - shelf.left,
        halfWidth: r * 0.8 + 3,
        height: Math.max(1, shelf.top - y - r),
      });
    }
    return hollows;
  }

  /** Карточки сдвинулись — комья едут с ними; карточка ушла — ушёл и ком. */
  follow(shelves: readonly Shelf[], isGone: (element: object) => boolean): void {
    for (const ball of [...this.all]) {
      const { shelf } = ball;
      if (!shelf || ball === this.held) continue;
      const now = shelves.find(({ element }) => element === shelf.element);
      if (!now) {
        if (isGone(shelf.element)) for (const one of this.stackAbove(ball)) this.remove(one);
        continue;
      }
      const across = (ball.x - shelf.left) / Math.max(1, shelf.right - shelf.left);
      const stretched = Math.abs(now.right - now.left - (shelf.right - shelf.left)) > 1.5;
      const x = stretched
        ? now.left + across * (now.right - now.left)
        : ball.x + now.left - shelf.left;
      const [dx, dy] = [x - ball.x, now.top - shelf.top];
      for (const one of this.stackAbove(ball)) {
        one.x += dx;
        one.y += dy;
      }
      ball.shelf = now;
    }
    for (const slump of this.slumps) {
      slump.shelf = shelves.find(({ element }) => element === slump.shelf.element) ?? slump.shelf;
    }
  }

  private stackAbove(ball: Ball): Ball[] {
    return this.all.filter((one) => standingOn(one).includes(ball));
  }
}
