import { describe, expect, it } from 'vitest';
import en from './en.json';
import fa from './fa.json';
import ru from './ru.json';
import zh from './zh.json';

// The subscription page and the tariff picker render `subscription.trafficReset.<mode>`
// for every periodic mode the bot can return, including the bot-only paid-period mode.
const MODES = ['DAY', 'WEEK', 'MONTH', 'MONTH_ROLLING', 'MONTH_PAID_PERIOD'];

describe('traffic reset mode labels', () => {
  it.each([
    ['en', en],
    ['ru', ru],
    ['zh', zh],
    ['fa', fa],
  ])('%s labels every periodic mode', (_lang, locale) => {
    const labels = (locale as { subscription: { trafficReset: Record<string, string> } })
      .subscription.trafficReset;
    for (const mode of MODES) expect(labels[mode]).toBeTruthy();
  });
});
