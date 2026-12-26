import { beforeEach, describe, expect, it } from 'vitest';
import { type Ball, hasFace, massOf, radiusOf, type Shelf } from './snowBalls';
import { SnowField } from './snowField';
import { SnowWorld } from './snowWorld';

const TOP = 300;
let world: SnowWorld;
let shelf: Shelf;

function run(seconds: number) {
  for (let i = 0; i < seconds * 60; i++) world.step(1 / 60, 900, 900);
}

/** Ведёт указатель, как мышь: по точке на кадр. */
function drag(from: [number, number], to: [number, number], speed = 400) {
  const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (speed / 60));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    world.point({ x: from[0] + (to[0] - from[0]) * t, y: from[1] + (to[1] - from[1]) * t });
    world.step(1 / 60, 900, 900);
  }
}

const place = (x: number, r: number) => world.balls.make({ x, y: TOP - r - 1 }, massOf(r));

/** Поднимает ком и ставит сверху на другой. */
function stack(ball: Ball, onto: Ball) {
  const above = onto.y - radiusOf(onto) - radiusOf(ball) - 4;
  world.point({ x: ball.x, y: ball.y }, true);
  world.grab({ x: ball.x, y: ball.y }, ball);
  drag([ball.x, ball.y], [ball.x, above - 20]);
  drag([ball.x, above - 20], [onto.x, above - 20]);
  drag([onto.x, above - 20], [onto.x, above]);
  run(0.4);
  world.release();
  world.leave();
  run(0.6);
}

beforeEach(() => {
  world = new SnowWorld({ heaviest: 5000, most: 12, crumbs: 200 });
  const field = new SnowField(800, 12, () => 0.5);
  field.setRoom(12);
  field.fill();
  shelf = { element: {}, left: 50, right: 850, top: TOP, field };
  world.setShelves([shelf], () => false);
});

describe('рука без нажатия', () => {
  it('ведёт вдоль снега: сгребает вал, он сворачивается в ком, ком растёт, за ним голый след', () => {
    world.point({ x: 150, y: TOP - 4 }, true);
    drag([150, TOP - 4], [320, TOP - 4]);
    expect(world.balls.all).toHaveLength(1);
    const early = world.balls.all[0].mass;
    drag([320, TOP - 4], [600, TOP - 4]);
    expect(world.balls.all).toHaveLength(1);
    expect(world.balls.all[0].mass).toBeGreaterThan(early * 1.3);
    expect(world.balls.all[0].x).toBeGreaterThan(590);
    expect(shelf.field.depth[350]).toBeLessThan(4);
    expect(shelf.field.depth[750]).toBeGreaterThan(5);
  });

  it('рука дрогнула вверх и вниз — вал не теряется и дорастает до кома', () => {
    world.point({ x: 150, y: TOP - 4 }, true);
    drag([150, TOP - 4], [185, TOP - 4], 240);
    drag([185, TOP - 4], [200, TOP - 26], 300);
    drag([200, TOP - 26], [330, TOP + 10], 300);
    expect(world.balls.all).toHaveLength(1);
  });

  it('ком прибавляет и на голом следу', () => {
    for (let x = 0; x < shelf.field.width; x++) shelf.field.cut(x, 0);
    const ball = place(200, 12);
    run(0.3);
    world.point({ x: 170, y: TOP - 10 }, true);
    const { mass } = ball;
    drag([170, TOP - 10], [500, TOP - 10], 300);
    expect(ball.x).toBeGreaterThan(490);
    expect(ball.mass).toBeGreaterThan(mass * 1.5);
  });

  it('в глубоком сугробе ком лепится уже через пару сантиметров, снег летит за рукой', () => {
    shelf.field.setRoom(40);
    shelf.field.fill();
    world.point({ x: 300, y: TOP - 14 }, true);
    drag([300, TOP - 14], [370, TOP - 14], 300);
    expect(world.balls.all).toHaveLength(1);
    expect(world.crumbs.all.length).toBeGreaterThan(8);
  });

  it('ком взбирается на глубокий сугроб и не пропахивает его до карточки', () => {
    shelf.field.setRoom(40);
    shelf.field.fill();
    const ball = place(400, 12);
    ball.y = TOP - 60;
    run(0.6);
    world.point({ x: ball.x - 25, y: ball.y }, true);
    drag([ball.x - 25, ball.y], [ball.x + 150, ball.y - 6], 250);
    expect(world.balls.all).toContain(ball);
    expect(shelf.top - ball.y - radiusOf(ball)).toBeGreaterThan(8);
    expect(shelf.field.depthAt(ball.x - shelf.left - 60)).toBeGreaterThan(8);
  });

  it('глубокий снег под рукой обваливается не сразу, а следом', () => {
    shelf.field.setRoom(40);
    shelf.field.fill();
    const before = shelf.field.depthAt(250);
    shelf.field.undermine(250, 2);
    shelf.field.cave(1 / 60, () => {});
    expect(shelf.field.depthAt(250)).toBeGreaterThan(before * 0.6);
    for (let i = 0; i < 30; i++) shelf.field.cave(1 / 60, () => {});
    expect(shelf.field.depthAt(250)).toBeCloseTo(2);
    expect(shelf.field.sinking).toBe(false);
  });

  it('пересекает снег поперёк — ком не появляется', () => {
    world.point({ x: 400, y: TOP - 80 }, true);
    drag([400, TOP - 80], [405, TOP + 60]);
    expect(world.balls.all).toHaveLength(0);
  });

  it('резкий взмах сметает снег комочками, а не катает', () => {
    world.point({ x: 150, y: TOP - 4 }, true);
    drag([150, TOP - 4], [650, TOP - 4], 2600);
    expect(world.crumbs.all.length).toBeGreaterThan(5);
    expect(world.balls.all).toHaveLength(0);
  });

  it('курсор перескочил через весь экран — комья на его пути остаются на месте', () => {
    const ball = place(400, 14);
    run(0.3);
    world.point({ x: 100, y: TOP - 10 }, true);
    world.step(1 / 60, 900, 900);
    world.point({ x: 800, y: TOP - 10 });
    run(0.5);
    expect(ball.x).toBeCloseTo(400, 0);
  });

  it('увёл указатель — недокатанный вал остаётся лежать', () => {
    const before = shelf.field.total();
    world.point({ x: 150, y: TOP - 4 }, true);
    drag([150, TOP - 4], [175, TOP - 4], 200);
    world.leave();
    run(0.5);
    expect(world.balls.all).toHaveLength(0);
    expect(shelf.field.total()).toBeGreaterThan(before * 0.93);
  });
});

describe('рука с нажатием', () => {
  it('горсть растёт, пока её водят по снегу, а слепленная коротким нажатием рассыпается', () => {
    world.point({ x: 200, y: TOP - 6 }, true);
    expect(world.grab({ x: 200, y: TOP - 6 })).toBe(true);
    drag([200, TOP - 6], [420, TOP - 6]);
    expect(radiusOf(world.balls.held as Ball)).toBeGreaterThan(6);
    world.release();
    run(1);
    expect(world.balls.all).toHaveLength(1);

    world.grab({ x: 700, y: TOP - 6 });
    run(0.1);
    world.release(true);
    expect(world.balls.all).toHaveLength(1);
  });

  it('там, где снега нет, взять нечего', () => {
    expect(world.grab({ x: 400, y: 100 })).toBe(false);
  });

  it('ком отстаёт от руки, как на пружине, и догоняет', () => {
    const ball = place(300, 12);
    run(0.3);
    world.grab({ x: ball.x, y: ball.y }, ball);
    world.point({ x: 420, y: 180 });
    run(0.05);
    expect(ball.x).toBeLessThan(400);
    run(1);
    expect(Math.abs(ball.x - 420)).toBeLessThan(1);
    expect(Math.abs(ball.y - 180)).toBeLessThan(1);
  });

  it('брошенный с силой разбивается, отпущенный у самого снега — ложится', () => {
    const thrown = place(300, 12);
    thrown.y = 60;
    run(1.5);
    expect(world.balls.all).toHaveLength(0);
    place(300, 12);
    run(1);
    expect(world.balls.all).toHaveLength(1);
    expect(world.balls.all[0].grounded).toBe(true);
  });
});

describe('снеговик', () => {
  it('ком на коме — снеговик: лицо появляется не сразу и следит за указателем', () => {
    const body = place(400, 18);
    const head = place(520, 12);
    run(0.3);
    stack(head, body);
    expect(head.on).toBe(body);
    expect(hasFace(head)).toBe(true);
    world.point({ x: 800, y: head.y }, true);
    run(1);
    expect(head.gaze.x).toBeGreaterThan(0.8);
    expect(Math.abs(head.x - body.x)).toBeLessThan(3);
  });

  it('голову можно снять, нижний ком остаётся', () => {
    const body = place(400, 18);
    const head = place(520, 12);
    run(0.3);
    stack(head, body);
    world.grab({ x: head.x, y: head.y }, head);
    drag([head.x, head.y], [600, 150]);
    expect(head.on).toBeNull();
    expect(hasFace(head)).toBe(false);
    expect(world.balls.all).toContain(body);
  });

  it('потянули за нижний ком — снеговик оседает в сугроб', () => {
    const body = place(400, 18);
    const head = place(520, 12);
    run(0.3);
    stack(head, body);
    const before = shelf.field.total();
    shelf.field.setRoom(40);
    world.point({ x: body.x, y: body.y }, true);
    world.grab({ x: body.x, y: body.y }, body);
    drag([body.x, body.y], [body.x + 40, body.y]);
    run(1.5);
    expect(world.balls.all).toHaveLength(0);
    expect(shelf.field.total()).toBeGreaterThan(before + 300);
  });

  it('ком заметно больше нижнего тот не держит', () => {
    const small = place(400, 11);
    const big = place(540, 19);
    run(0.3);
    stack(big, small);
    run(1.5);
    expect(world.balls.all).toHaveLength(0);
  });

  it('снежок с размаху разбивает голову, туловище стоит', () => {
    const body = place(400, 18);
    const head = place(520, 12);
    run(0.3);
    stack(head, body);
    const shot = world.balls.make({ x: head.x - 90, y: head.y }, massOf(8), 900);
    run(0.6);
    expect(world.balls.all).not.toContain(shot);
    expect(world.balls.all).not.toContain(head);
    expect(world.balls.all).toContain(body);
  });
});

it('карточка сдвинулась — ком едет с ней, ушла — исчезает', () => {
  const ball = place(300, 12);
  run(0.3);
  const { x, y } = ball;
  const moved = { ...shelf, left: 60, right: 860, top: TOP + 25 };
  world.setShelves([moved], () => false);
  expect(ball.x).toBeCloseTo(x + 10);
  expect(ball.y).toBeCloseTo(y + 25);
  world.setShelves([], () => true);
  expect(world.balls.all).toHaveLength(0);
});

it('слишком тяжёлый ком оседает под своим весом', () => {
  place(400, 33);
  run(1.6);
  expect(world.balls.all).toHaveLength(0);
});

describe('ком легко взять', () => {
  it('медленно подведённая рука ком не толкает, быстрая — катит', () => {
    const ball = place(400, 14);
    run(0.3);
    const { x } = ball;
    world.point({ x: 340, y: ball.y }, true);
    run(0.3);
    drag([340, ball.y], [x - 8, ball.y], 80);
    expect(Math.abs(ball.x - x)).toBeLessThan(2);
    world.leave();
    world.point({ x: 330, y: ball.y }, true);
    drag([330, ball.y], [460, ball.y], 400);
    expect(ball.x).toBeGreaterThan(x + 40);
  });

  it('берётся и чуть мимо', () => {
    const ball = place(400, 10);
    run(0.3);
    expect(world.grab({ x: ball.x + 21, y: ball.y })).toBe(true);
    expect(world.balls.held).toBe(ball);
  });

  it('нажали, пока сгребали: весь вал в руке', () => {
    world.point({ x: 150, y: TOP - 4 }, true);
    drag([150, TOP - 4], [185, TOP - 4], 240);
    expect(world.balls.all).toHaveLength(0);
    expect(world.grab({ x: 185, y: TOP - 30 })).toBe(true);
    expect(world.balls.held?.mass).toBeGreaterThan(80);
  });

  it('горсть в руке растёт, пока ею водят по снегу', () => {
    world.point({ x: 200, y: TOP - 4 }, true);
    world.grab({ x: 200, y: TOP - 4 });
    const held = world.balls.held as Ball;
    const { mass } = held;
    drag([200, TOP - 4], [380, TOP - 4], 300);
    expect(held.mass).toBeGreaterThan(mass * 4);
  });

  it('выпущенный из руки ком не разбивается, брошенный с размаху — разбивается', () => {
    const ball = place(400, 14);
    ball.y = TOP - 170;
    run(1);
    expect(world.balls.all).toContain(ball);
    ball.vx = 700;
    run(0.1);
    expect(world.balls.all).not.toContain(ball);
  });
});
