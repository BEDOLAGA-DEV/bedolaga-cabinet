import { describe, expect, it } from 'vitest';
import { createCrumb, createFlake, flakeBudget, moveCrumb, moveFlake } from './snowFlakes';

describe('снежинки', () => {
  it('на телефоне и слабом устройстве их меньше', () => {
    const desktop = flakeBudget(1440, 900, { compact: false, weak: false });
    const phone = flakeBudget(390, 844, { compact: true, weak: false });
    const weakPhone = flakeBudget(390, 844, { compact: true, weak: true });
    expect(phone).toBeLessThan(desktop);
    expect(weakPhone).toBeLessThan(phone);
    expect(flakeBudget(7680, 4320, { compact: false, weak: false })).toBeLessThanOrEqual(150);
  });

  it('падает вниз и не пропадает за боковым краем', () => {
    const flake = createFlake(400, 800, false, () => 0.5);
    const start = flake.y;
    flake.x = -9;
    moveFlake(flake, 0.016, 400);
    expect(flake.y).toBeGreaterThan(start);
    expect(flake.x).toBeGreaterThan(390);
  });

  it('осыпь ускоряется вниз и гаснет', () => {
    const crumb = createCrumb(10, 10, 50, () => 0.5);
    let steps = 0;
    while (moveCrumb(crumb, 0.05) && steps < 100) steps++;
    expect(crumb.y).toBeGreaterThan(10);
    expect(steps).toBeLessThan(25);
  });
});
