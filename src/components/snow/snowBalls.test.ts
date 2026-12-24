import { describe, expect, it } from 'vitest';
import {
  type Ball,
  createBall,
  followGrounds,
  type Ground,
  grab,
  release,
  rollUp,
  stackOf,
  stepBalls,
} from './snowBalls';

const card: Ground = { element: {}, left: 100, right: 500, top: 400, radius: 16 };
const world = { width: 800, height: 1000 };

function drop(x: number, y: number, r: number, vx = 0, vy = 0): Ball {
  const ball = createBall(x, y, r);
  release(ball, vx, vy);
  return ball;
}

function run(balls: Ball[], seconds = 3, grounds: Ground[] = [card]) {
  const splashes = [];
  for (let t = 0; t < seconds; t += 0.016)
    splashes.push(...stepBalls(balls, grounds, 0.016, world));
  return splashes;
}

/** Три кома, поставленные друг на друга. */
function snowman(): Ball[] {
  const balls = [drop(300, 370, 20)];
  run(balls);
  for (const r of [15, 11]) {
    const top = stackOf(balls[0])[balls.length - 1];
    balls.push(drop(302, top.y - top.r - r - 4, r));
    run(balls);
  }
  return balls;
}

describe('снежок', () => {
  it('растёт от собранного снега, но не больше предела', () => {
    const ball = createBall(0, 0, 5);
    rollUp(ball, 300, 20);
    expect(ball.r).toBeGreaterThan(10);
    rollUp(ball, 90000, 20);
    expect(ball.r).toBe(20);
  });

  it('отпущенный рядом с карточкой ложится на её край', () => {
    const balls = [drop(300, 340, 10)];
    expect(run(balls)).toEqual([]);
    expect(balls[0].state).toBe('resting');
    expect(balls[0].y).toBeCloseTo(390);
  });

  it('брошенный с силой рассыпается', () => {
    const balls = [drop(300, 200, 10, 0, 1600)];
    expect(run(balls)).toHaveLength(1);
    expect(balls).toHaveLength(0);
  });

  it('мимо карточек улетает за край страницы без следа', () => {
    const balls = [drop(700, 200, 10)];
    expect(run(balls)).toEqual([]);
    expect(balls).toHaveLength(0);
  });

  it('едет вместе с карточкой и пропадает вместе с ней', () => {
    const balls = [drop(300, 370, 10)];
    run(balls);
    const moved = { ...card, left: 150, right: 550, top: 450 };
    expect(followGrounds(balls, [moved], () => false)).toEqual([]);
    expect(balls[0].x).toBeCloseTo(350);
    expect(balls[0].y).toBeCloseTo(440);
    expect(followGrounds(balls, [], () => true)).toEqual(balls);
  });
});

describe('снеговик', () => {
  it('три кома, поставленные друг на друга, держатся ровно', () => {
    const balls = snowman();
    expect(stackOf(balls[0])).toEqual(balls);
    expect(new Set(balls.map(({ x }) => x)).size).toBe(1);
    expect(balls[2].y).toBeLessThan(balls[1].y);
  });

  it('четвёртый ком и ком крупнее нижнего не встают', () => {
    const balls = snowman();
    balls.push(drop(300, balls[2].y - 30, 8));
    run(balls);
    expect(stackOf(balls[0])).toHaveLength(3);

    const pair = [drop(300, 380, 10)];
    run(pair);
    pair.push(drop(303, 345, 18));
    run(pair);
    expect(stackOf(pair[0])).toHaveLength(1);
  });

  it('голову можно снять, а за нижний ком — унести целиком', () => {
    const balls = snowman();
    grab(balls[2]);
    expect(stackOf(balls[0])).toHaveLength(2);
    grab(balls[0]);
    expect(balls[0].above).toBe(balls[1]);
  });

  it('снежок сбивает снеговика', () => {
    const balls = snowman();
    balls.push(drop(150, balls[1].y, 9, 900, -100));
    expect(run(balls).length).toBeGreaterThanOrEqual(2);
    expect(balls.every(({ above, below }) => !above && !below)).toBe(true);
  });
});
