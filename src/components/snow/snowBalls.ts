/**
 * Снежки: полёт, приземление, снеговики. Без canvas и DOM.
 * Координаты — слоя страницы (едут вместе с карточками), скорости — px/с.
 */
import { cornerDrop } from './snowPile';

export interface Ball {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  angle: number;
  state: 'held' | 'flying' | 'rolling' | 'resting' | 'stacked';
  /** Ком, на котором стоит этот, и ком, который стоит на этом. */
  below: Ball | null;
  above: Ball | null;
  /** Карточка под комом: сдвинется она — сдвинется и ком. */
  ground: object | null;
  /** Место на карточке от её левого края. */
  offset: number;
}

export interface Ground {
  element: object;
  left: number;
  right: number;
  top: number;
  radius: number;
}

export interface Splash {
  x: number;
  y: number;
  r: number;
  vx: number;
}

export const MIN_BALL = 4;
const GRAVITY = 1500;
/** Удар сильнее — снежок рассыпается. */
const SHATTER_SPEED = 950;
/** Снежок такой скорости сбивает снеговика. */
const KNOCK_SPEED = 380;
const MAX_THROW = 1700;
/** Насколько верхний ком утоплен в нижний. */
const NEST = 0.84;
const MAX_STACK = 3;

export function createBall(x: number, y: number, r: number): Ball {
  return {
    x,
    y,
    r,
    vx: 0,
    vy: 0,
    angle: 0,
    state: 'held',
    below: null,
    above: null,
    ground: null,
    offset: 0,
  };
}

/** Снег, собранный по дороге: площадь кома растёт на площадь снятого снега. */
export function rollUp(ball: Ball, area: number, maxRadius: number): void {
  ball.r = Math.min(maxRadius, Math.sqrt(ball.r * ball.r + (area * 1.3) / Math.PI));
}

export function stackOf(ball: Ball): Ball[] {
  let root = ball;
  while (root.below) root = root.below;
  const stack = [root];
  while (stack[stack.length - 1].above) stack.push(stack[stack.length - 1].above as Ball);
  return stack;
}

/** Комья снеговика держатся друг за друга: верхние стоят ровно над нижним. */
export function alignStack(ball: Ball): void {
  for (let next = ball.above, under = ball; next; under = next, next = next.above) {
    next.x = under.x;
    next.y = under.y - (under.r + next.r) * NEST;
  }
}

function detach(ball: Ball): void {
  if (ball.below) ball.below.above = null;
  ball.below = null;
}

/** Взяли в руку: верхний ком снимается со снеговика, нижний уносит всё, что на нём. */
export function grab(ball: Ball): void {
  detach(ball);
  ball.state = 'held';
  ball.ground = null;
  ball.vx = 0;
  ball.vy = 0;
}

export function release(ball: Ball, vx: number, vy: number): void {
  const speed = Math.hypot(vx, vy);
  const limit = speed > MAX_THROW ? MAX_THROW / speed : 1;
  ball.vx = vx * limit;
  ball.vy = vy * limit;
  ball.state = 'flying';
}

function groundLine(ground: Ground, x: number): number {
  return ground.top + cornerDrop(x - ground.left, ground.right - ground.left, ground.radius);
}

/** Верх карточки, на котором ком лежал бы при этой высоте; null — карточки здесь нет. */
export function groundUnder(
  grounds: readonly Ground[],
  x: number,
  bottomFrom: number,
  bottomTo: number,
): { ground: Ground; line: number } | null {
  let best: { ground: Ground; line: number } | null = null;
  for (const ground of grounds) {
    if (x < ground.left || x > ground.right) continue;
    const line = groundLine(ground, x);
    if (bottomFrom > line + 2 || bottomTo < line) continue;
    if (!best || line < best.line) best = { ground, line };
  }
  return best;
}

function standOn(ball: Ball, ground: Ground, line: number): void {
  ball.ground = ground.element;
  ball.offset = ball.x - ground.left;
  ball.y = line - ball.r;
}

/** Карточки сдвинулись. Возвращает комья, чья карточка ушла со страницы. */
export function followGrounds(
  balls: readonly Ball[],
  grounds: readonly Ground[],
  isGone: (element: object) => boolean,
): Ball[] {
  const gone: Ball[] = [];
  for (const ball of balls) {
    if (!ball.ground) continue;
    if (isGone(ball.ground)) {
      gone.push(...stackOf(ball));
      continue;
    }
    const ground = grounds.find(({ element }) => element === ball.ground);
    if (!ground) continue;
    ball.offset = Math.min(ball.offset, ground.right - ground.left);
    ball.x = ground.left + ball.offset;
    ball.y = groundLine(ground, ball.x) - ball.r;
    alignStack(ball);
  }
  return gone;
}

/** Поставить на другой ком, если тот не занят и не меньше. */
function tryStack(ball: Ball, target: Ball): boolean {
  if (target.above || ball.r > target.r * 1.12) return false;
  if (stackOf(target).length + stackOf(ball).length > MAX_STACK) return false;
  ball.below = target;
  target.above = ball;
  ball.state = 'stacked';
  ball.ground = null;
  ball.vx = 0;
  ball.vy = 0;
  ball.angle = 0;
  alignStack(target);
  return true;
}

/**
 * Один шаг. Рассыпавшиеся и улетевшие комья убираются из `balls`,
 * места, где снег рассыпался, возвращаются для брызг.
 */
export function stepBalls(
  balls: Ball[],
  grounds: readonly Ground[],
  seconds: number,
  world: { width: number; height: number },
): Splash[] {
  const splashes: Splash[] = [];
  const dead = new Set<Ball>();
  const shatter = (ball: Ball) => {
    for (const part of stackOf(ball)) {
      if (dead.has(part)) continue;
      dead.add(part);
      splashes.push({ x: part.x, y: part.y, r: part.r, vx: ball.vx });
    }
  };
  /** Снеговика сбили: голова разлетается, остальное падает. */
  const knock = (ball: Ball, push: number) => {
    const stack = stackOf(ball);
    const top = stack[stack.length - 1];
    for (const part of stack) {
      part.below = null;
      part.above = null;
      part.ground = null;
      part.state = 'flying';
      part.vx = push * (0.35 + 0.2 * stack.indexOf(part));
      part.vy = -140;
    }
    if (stack.length > 1) shatter(top);
  };

  for (const ball of balls) {
    if (dead.has(ball) || (ball.state !== 'flying' && ball.state !== 'rolling')) continue;
    if (ball.state === 'rolling') {
      ball.vx *= Math.exp(-2.6 * seconds);
      ball.x += ball.vx * seconds;
      if (!ball.above) ball.angle += (ball.vx * seconds) / ball.r;
      const ground = grounds.find(({ element }) => element === ball.ground);
      if (!ground || ball.x < ground.left || ball.x > ground.right) {
        ball.state = 'flying';
        ball.ground = null;
      } else {
        standOn(ball, ground, groundLine(ground, ball.x));
        if (Math.abs(ball.vx) < 8) ball.state = 'resting';
      }
      alignStack(ball);
      continue;
    }

    const before = ball.y;
    ball.vy += GRAVITY * seconds;
    ball.x += ball.vx * seconds;
    ball.y += ball.vy * seconds;
    if (!ball.above) ball.angle += (ball.vx * seconds) / (ball.r * 2);
    const speed = Math.hypot(ball.vx, ball.vy);

    if (ball.x < ball.r || ball.x > world.width - ball.r) {
      if (Math.abs(ball.vx) > SHATTER_SPEED * 0.7) {
        shatter(ball);
        continue;
      }
      ball.x = Math.min(world.width - ball.r, Math.max(ball.r, ball.x));
      ball.vx *= -0.3;
    }

    const hit = balls.find(
      (other) =>
        other !== ball &&
        !dead.has(other) &&
        (other.state === 'resting' || other.state === 'stacked' || other.state === 'rolling') &&
        !stackOf(ball).includes(other) &&
        Math.hypot(other.x - ball.x, other.y - ball.y) < (other.r + ball.r) * 0.92,
    );
    if (hit) {
      const fromAbove = before < hit.y - hit.r * 0.5 && Math.abs(ball.x - hit.x) < hit.r * 0.9;
      if (fromAbove && speed < SHATTER_SPEED && tryStack(ball, hit)) continue;
      if (speed > KNOCK_SPEED) {
        knock(hit, ball.vx || 60);
        shatter(ball);
        continue;
      }
      // Лёгкое касание: скатывается в сторону.
      const side = Math.sign(ball.x - hit.x) || 1;
      ball.vx = side * Math.max(70, Math.abs(ball.vx) * 0.4);
      ball.x = hit.x + side * (hit.r + ball.r) * 0.93;
    }

    if (ball.vy > 0) {
      const landing = groundUnder(grounds, ball.x, before + ball.r, ball.y + ball.r);
      if (landing) {
        if (speed > SHATTER_SPEED) {
          ball.y = landing.line - ball.r;
          shatter(ball);
          continue;
        }
        ball.y = landing.line - ball.r;
        if (ball.vy > 260) {
          ball.vy *= -0.2;
          ball.vx *= 0.7;
        } else {
          ball.vy = 0;
          ball.state = 'rolling';
          standOn(ball, landing.ground, landing.line);
        }
      }
    }
    alignStack(ball);
    if (ball.y - ball.r > world.height) for (const part of stackOf(ball)) dead.add(part);
  }

  if (dead.size > 0) {
    for (const ball of dead) {
      if (ball.below && !dead.has(ball.below)) ball.below.above = null;
      if (ball.above && !dead.has(ball.above)) ball.above.below = null;
    }
    for (let i = balls.length - 1; i >= 0; i--) if (dead.has(balls[i])) balls.splice(i, 1);
  }
  return splashes;
}
