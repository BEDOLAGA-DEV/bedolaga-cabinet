import { describe, expect, it } from 'vitest';
import { blow, createFlake, Crumbs, flakeBudget, type Gust, moveFlake } from './snowFlakes';
import { SnowField } from './snowField';

const half = () => 0.5;
const look = { size: 1, speed: 1 };

it('на телефоне и слабом устройстве снежинок меньше', () => {
  const desktop = flakeBudget(1440, 900, { compact: false, weak: false });
  expect(desktop).toBeGreaterThan(100);
  expect(flakeBudget(1440, 900, { compact: false, weak: true })).toBeLessThan(desktop);
  expect(flakeBudget(390, 844, { compact: true, weak: false })).toBeLessThanOrEqual(60);
});

it('снежинка падает и возвращается с другой стороны экрана', () => {
  const flake = createFlake(400, 800, true, half);
  const { y } = flake;
  moveFlake(flake, 0.5, 0, 400, [], look);
  expect(flake.y).toBeGreaterThan(y);
  flake.x = 420;
  moveFlake(flake, 0.016, 0, 400, [], look);
  expect(flake.x).toBeLessThan(20);
});

it('порыв за указателем увлекает ближние снежинки, дальние не трогает', () => {
  const gusts: Gust[] = [];
  expect(blow(gusts, { x: 0, y: 300, time: 0 }, { x: 5, y: 300, time: 16 }, 9)).toBe(false);
  blow(gusts, { x: 60, y: 300, time: 0 }, { x: 140, y: 300, time: 16 }, 9);
  const near = { ...createFlake(900, 800, true, half), x: 150, y: 300 };
  const far = { ...near, x: 800 };
  for (let i = 0; i < 20; i++) {
    moveFlake(near, 0.016, 0, 900, gusts, look);
    moveFlake(far, 0.016, 0, 900, gusts, look);
  }
  expect(near.vx).toBeGreaterThan(10);
  expect(Math.abs(far.vx)).toBeLessThan(1);
});

describe('Crumbs', () => {
  const calm = { x: -1e4, y: 0, vx: 0, vy: 0 };

  it('сорванный снег падает на карточку и остаётся на ней', () => {
    const field = new SnowField(300, 0, half);
    field.setRoom(20);
    const before = field.total();
    const crumbs = new Crumbs(100);
    crumbs.throw({ x: 150, y: 60, amount: 300, vx: 0, vy: -80, spread: 5, scatter: 60 });
    expect(crumbs.all.length).toBeGreaterThan(3);
    const shelf = { element: {}, left: 0, right: 300, top: 100, field };
    for (let i = 0; i < 180; i++) crumbs.step(1 / 60, [shelf], calm);
    expect(crumbs.all).toHaveLength(0);
    expect(field.total()).toBeGreaterThan(before + 10);
  });

  it('их не бывает больше отведённого', () => {
    const crumbs = new Crumbs(20);
    crumbs.throw({ x: 0, y: 0, amount: 1e5, vx: 0, vy: 0, spread: 5, scatter: 60 });
    expect(crumbs.all).toHaveLength(20);
  });
});
