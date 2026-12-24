import { describe, expect, it } from 'vitest';
import {
  brushPile,
  brushPoints,
  COLUMN_WIDTH,
  cornerDrop,
  createPile,
  fillPile,
  growPile,
  headroomAbove,
  heightAt,
  landFlake,
  markDrawn,
  resizePile,
  type SnowPile,
} from './snowPile';

/** Повторяемая «случайность»: тест не должен зависеть от удачи. */
function seeded(seed = 7) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

const MAX = 10;
const make = (width = 400, radius = 16) => createPile(width, radius, MAX, seeded());
const total = (pile: SnowPile) => pile.heights.reduce((sum, height) => sum + height, 0);

function snowFor(pile: SnowPile, seconds: number) {
  for (let i = 0; i < seconds * 10; i++) growPile(pile, 0.1);
}

describe('снег копится', () => {
  it('начинается с голого края и растёт до ограниченной высоты', () => {
    const pile = make();
    expect(total(pile)).toBe(0);

    snowFor(pile, 10);
    const early = total(pile);
    snowFor(pile, 120);

    expect(early).toBeGreaterThan(0);
    expect(total(pile)).toBeGreaterThan(early);
    expect(Math.max(...pile.heights)).toBeLessThanOrEqual(MAX);
  });

  it('линия снега неровная, но без обрывов между соседними колонками', () => {
    const pile = make();
    snowFor(pile, 120);
    const middle = [...pile.heights].slice(10, -10);

    expect(Math.max(...middle) - Math.min(...middle)).toBeGreaterThan(2);
    for (let i = 1; i < middle.length; i++) {
      expect(Math.abs(middle[i] - middle[i - 1])).toBeLessThan(2.5);
    }
  });

  it('на скруглении угла снег не держится', () => {
    const pile = make(400, 24);
    snowFor(pile, 120);
    expect(pile.heights[0]).toBe(0);
    expect(heightAt(pile, 400)).toBe(0);
    expect(cornerDrop(0, 400, 24)).toBe(24);
    expect(cornerDrop(200, 400, 24)).toBe(0);
  });

  it('упавшая снежинка добавляет бугорок только там, где упала', () => {
    const pile = make();
    landFlake(pile, 200, 4);
    expect(heightAt(pile, 200)).toBeGreaterThan(0);
    expect(heightAt(pile, 100)).toBe(0);
  });

  it('снежинки не растят сугроб без предела', () => {
    const pile = make();
    for (let i = 0; i < 5000; i++) landFlake(pile, 200, 4);
    expect(Math.max(...pile.heights)).toBeLessThanOrEqual(MAX + 0.001);
  });

  it('новая ширина карточки сохраняет наметённое', () => {
    const pile = make();
    snowFor(pile, 120);
    const wider = resizePile(pile, 800, 16, MAX, seeded(3));
    expect(wider.heights.length).toBe(800 / COLUMN_WIDTH + 1);
    expect(total(wider)).toBeGreaterThan(total(pile));
  });
});

describe('полный сугроб не требует работы', () => {
  it('со временем замирает: не меняется и не просит перерисовки', () => {
    const pile = make();
    for (let i = 0; i < 3000 && !pile.settled; i++) {
      growPile(pile, 0.1);
      if (pile.dirty) markDrawn(pile);
    }
    expect(pile.settled).toBe(true);
    expect(pile.dirty).toBe(false);
    const before = [...pile.heights];
    growPile(pile, 10);
    landFlake(pile, 200, 4);
    expect([...pile.heights]).toEqual(before);
    expect(pile.dirty).toBe(false);
  });

  it('пока растёт, перерисовывается куда реже, чем пересчитывается', () => {
    const pile = make();
    markDrawn(pile);
    let redraws = 0;
    for (let i = 0; i < 1200; i++) {
      growPile(pile, 0.1);
      if (!pile.dirty) continue;
      redraws++;
      markDrawn(pile);
    }
    expect(redraws).toBeGreaterThan(10);
    expect(redraws).toBeLessThan(120);
  });

  it('смахнули — снова растёт', () => {
    const pile = make();
    fillPile(pile);
    markDrawn(pile);
    expect(pile.settled).toBe(true);
    brushPile(pile, 200, 20, seeded());
    expect(pile.settled).toBe(false);
    expect(pile.dirty).toBe(true);
    snowFor(pile, 60);
    expect(heightAt(pile, 200)).toBeGreaterThan(2);
  });

  it('готовый сугроб такой же высоты, как наметённый', () => {
    const ready = make();
    fillPile(ready);
    const grown = make();
    snowFor(grown, 200);
    expect(Math.abs(total(ready) - total(grown)) / total(grown)).toBeLessThan(0.15);
  });
});

describe('снег смахивают', () => {
  it('в месте касания снега почти нет, в стороне он остаётся', () => {
    const pile = make();
    snowFor(pile, 120);
    const aside = heightAt(pile, 80);
    const before = heightAt(pile, 200);

    const fallen = brushPile(pile, 200, 20, seeded());

    expect(heightAt(pile, 200)).toBeLessThan(before * 0.1);
    expect(heightAt(pile, 80)).toBe(aside);
    expect(fallen.length).toBeGreaterThan(3);
    expect(fallen.every((lump) => Math.abs(lump.x - 200) <= 20 && lump.amount > 0)).toBe(true);
  });

  it('сорвано ровно столько, сколько убыло', () => {
    const pile = make();
    snowFor(pile, 60);
    const before = total(pile);
    const fallen = brushPile(pile, 200, 20, seeded());
    const amount = fallen.reduce((sum, lump) => sum + lump.amount, 0);
    expect(before - total(pile)).toBeGreaterThanOrEqual(amount - 0.001);
    expect(before - total(pile)).toBeLessThan(amount + 1);
  });

  it('отвесные края выемки осыпаются внутрь', () => {
    const pile = make();
    pile.heights.fill(8, 10, 45);
    pile.heights.fill(0, 45, 56);
    pile.heights.fill(8, 56, 90);
    growPile(pile, 0.01);
    expect(pile.heights[44]).toBeLessThan(8);
    expect(pile.heights[45]).toBeGreaterThan(1);
    expect(pile.heights[50]).toBeLessThan(0.5);
  });

  it('место какое-то время голое, потом его снова заметает', () => {
    const pile = make();
    snowFor(pile, 120);
    const full = heightAt(pile, 200);
    for (let x = 140; x <= 260; x += 10) brushPile(pile, x, 20, seeded(x));

    snowFor(pile, 1);
    expect(heightAt(pile, 200)).toBeLessThan(0.5);
    snowFor(pile, 120);
    expect(heightAt(pile, 200)).toBeGreaterThan(full * 0.8);
  });

  it('по голому краю смахивать нечего', () => {
    expect(brushPile(make(), 200, 20, seeded())).toEqual([]);
  });
});

describe('движение указателя', () => {
  const card = { left: 100, right: 500, top: 300, bottom: 300 };

  it('вдоль края задевает всё, что было между двумя событиями', () => {
    const points = brushPoints(card, 8, { x: 150, y: 296 }, { x: 350, y: 296 }, 17);
    expect(points[0]).toBe(50);
    expect(points[points.length - 1]).toBe(250);
    for (let i = 1; i < points.length; i++) expect(points[i] - points[i - 1]).toBeLessThan(17);
  });

  it('быстрый взмах сверху вниз не перескакивает полосу снега', () => {
    const points = brushPoints(card, 8, { x: 200, y: 100 }, { x: 200, y: 600 }, 17);
    expect(points.length).toBeGreaterThan(0);
    expect(points[0]).toBe(100);
  });

  it('внутри карточки и в стороне от неё снег не трогает', () => {
    expect(brushPoints(card, 8, { x: 200, y: 340 }, { x: 300, y: 400 }, 17)).toEqual([]);
    expect(brushPoints(card, 8, { x: 10, y: 296 }, { x: 40, y: 296 }, 17)).toEqual([]);
  });
});

describe('место над карточкой', () => {
  const card = { left: 100, right: 500, top: 300, bottom: 400 };

  it('сугроб ниже текста, стоящего прямо над карточкой', () => {
    const heading = { left: 100, right: 200, top: 270, bottom: 294 };
    expect(headroomAbove(card, [card, heading], MAX)).toBe(5);
  });

  it('сосед сбоку, содержимое карточки и далёкий текст не мешают', () => {
    const neighbour = { left: 510, right: 900, top: 200, bottom: 299 };
    const inside = { left: 120, right: 300, top: 320, bottom: 340 };
    const far = { left: 100, right: 500, top: 100, bottom: 200 };
    expect(headroomAbove(card, [neighbour, inside, far], MAX)).toBe(MAX);
  });

  it('вплотную к соседу места нет', () => {
    const touching = { left: 100, right: 500, top: 200, bottom: 300 };
    expect(headroomAbove(card, [touching], MAX)).toBe(0);
  });
});
