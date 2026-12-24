import { describe, expect, it } from 'vitest';
import { cornerDrop, headroomAbove, SnowField } from './snowField';

const half = () => 0.5;
const field = (room = 30) => {
  const made = new SnowField(300, 16, half);
  made.setRoom(room);
  made.fill();
  made.markDrawn();
  return made;
};

describe('SnowField', () => {
  it('карточка сначала голая, снег наметает постепенно и не выше свободного места', () => {
    const snow = new SnowField(300, 16, half);
    const wait = (seconds: number) => {
      for (let i = 0; i < seconds * 10; i++) {
        snow.grow(0.1);
        snow.markDrawn();
      }
      return snow.peak();
    };
    snow.setRoom(30);
    expect(snow.peak()).toBe(0);
    expect(wait(2)).toBeLessThan(1);
    const minute = wait(58);
    expect(minute).toBeGreaterThan(5);
    expect(minute).toBeLessThan(15);
    const tenMinutes = wait(540);
    expect(tenMinutes).toBeGreaterThan(minute + 5);
    expect(tenMinutes).toBeLessThanOrEqual(30);
    wait(3000);
    expect(snow.settled).toBe(true);
    expect(snow.peak()).toBeGreaterThan(24);
  });

  it('к краям карточки сугроб сходит на нет', () => {
    const snow = field();
    expect(snow.depth[0]).toBe(0);
    expect(snow.depth[299]).toBeLessThan(1);
    expect(snow.depth[4]).toBeLessThan(snow.depth[40]);
  });

  it('снятый снег возвращается по площади, а перерисовать просят только это место', () => {
    const snow = field();
    const before = snow.depth[100];
    expect(snow.cut(100, 5)).toBeCloseTo(before - 5);
    expect([snow.dirtyFrom, snow.dirtyTo]).toEqual([100, 100]);
    expect(snow.settled).toBe(false);
  });

  it('срытый край осыпается: стенка становится пологой, снега не прибавилось и не убавилось', () => {
    const snow = field();
    for (let x = 140; x < 170; x++) snow.cut(x, 1, 1);
    const total = snow.total();
    const wall = Math.abs(snow.depth[139] - snow.depth[140]);
    for (let i = 0; i < 60; i++) snow.crumble(1 / 60);
    expect(Math.abs(snow.depth[139] - snow.depth[140])).toBeLessThan(wall / 3);
    expect(snow.total()).toBeCloseTo(total, 0);
    expect(snow.crumbling).toBe(false);
  });

  it('примятый снег не проминается до самой карточки', () => {
    const snow = field();
    const before = snow.depth[100];
    for (let i = 0; i < 20; i++) snow.press(100, 0);
    expect(snow.depth[100]).toBeCloseTo(before * 0.3);
  });

  it('кучка в тесном месте не лезет на текст над карточкой', () => {
    const snow = field(10);
    snow.heap(9000, 150, 40);
    expect(snow.peak()).toBeLessThanOrEqual(12);
  });

  it('под лежащим комом не заметает', () => {
    const snow = new SnowField(300, 0, half);
    const open = new SnowField(300, 0, half);
    snow.setRoom(30);
    open.setRoom(30);
    for (let i = 0; i < 600; i++) {
      snow.grow(1, [{ x: 150, halfWidth: 12, height: 6 }]);
      open.grow(1);
    }
    expect(snow.depth[150]).toBeLessThanOrEqual(6.01);
    expect(open.depth[150]).toBeGreaterThan(12);
    expect(snow.depth[60]).toBeCloseTo(open.depth[60]);
  });

  it('новая ширина карточки сохраняет наметённое', () => {
    const wide = new SnowField(600, 16, half, field());
    expect(wide.room).toBe(30);
    expect(wide.depth[200]).toBeCloseTo(field().depth[100], 0);
  });
});

it('скругление опускает только углы', () => {
  expect(cornerDrop(0, 200, 16)).toBe(16);
  expect(cornerDrop(100, 200, 16)).toBe(0);
});

it('место над карточкой ограничивает то, что стоит прямо над ней', () => {
  const card = { left: 0, right: 200, top: 100, bottom: 200 };
  const over = { left: 50, right: 90, top: 60, bottom: 84 };
  const aside = { left: 300, right: 400, top: 60, bottom: 98 };
  expect(headroomAbove(card, [card, aside], 40)).toBe(40);
  expect(headroomAbove(card, [card, over, aside], 40)).toBe(15);
});
