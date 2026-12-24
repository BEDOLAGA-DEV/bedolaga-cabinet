// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  canvasScale,
  currentLevel,
  lowerLevel,
  rememberLevel,
  snowSupported,
  startingLevel,
  telegramPerformanceClass,
} from './deviceLevel';

const browser =
  'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/113.0.5672.136 Mobile Safari/537.36';
const telegram = (level: string, model = 'Google sdk_gphone64_arm64') =>
  `${browser} Telegram-Android/11.3.3 (${model}; Android 14; SDK 34; ${level})`;

afterEach(() => sessionStorage.clear());

describe('класс устройства из User-Agent Telegram', () => {
  it('читает пример из документации и остальные классы', () => {
    expect(telegramPerformanceClass(telegram('LOW'))).toBe('LOW');
    expect(telegramPerformanceClass(telegram('AVERAGE'))).toBe('AVERAGE');
    expect(telegramPerformanceClass(telegram('HIGH'))).toBe('HIGH');
  });

  it('скобки и точки с запятой в названии модели не мешают', () => {
    expect(telegramPerformanceClass(telegram('LOW', 'Acme Tab (2020; LTE)'))).toBe('LOW');
  });

  it('обычный браузер, незнакомый класс и слово LOW в модели — не класс', () => {
    expect(telegramPerformanceClass(browser)).toBeNull();
    expect(telegramPerformanceClass(telegram('ULTRA'))).toBeNull();
    expect(telegramPerformanceClass(`${browser} (LOW)`)).toBeNull();
    expect(telegramPerformanceClass(telegram('HIGH', 'LOW; LOW'))).toBe('HIGH');
  });
});

describe('уровень снега', () => {
  it('слабые устройства начинают ниже', () => {
    expect(startingLevel({ userAgent: telegram('LOW'), cores: 8 })).toBe('static');
    expect(startingLevel({ userAgent: telegram('AVERAGE'), cores: 8 })).toBe('light');
    expect(startingLevel({ userAgent: telegram('HIGH'), cores: 8, memory: 8 })).toBe('full');
    expect(startingLevel({ userAgent: browser, cores: 4 })).toBe('light');
    expect(startingLevel({ userAgent: browser, cores: 8, memory: 2 })).toBe('static');
    expect(startingLevel({ userAgent: browser })).toBe('full');
  });

  it('спускается до полного отключения и дальше не идёт', () => {
    expect(lowerLevel('full')).toBe('light');
    expect(lowerLevel('sparse')).toBe('static');
    expect(lowerLevel('static')).toBe('off');
    expect(lowerLevel('off')).toBe('off');
  });

  it('сниженный уровень помнится до конца сессии, мусор в хранилище не мешает', () => {
    rememberLevel('off');
    expect(currentLevel()).toBe('off');
    sessionStorage.setItem('snow_level', 'nonsense');
    expect(currentLevel()).not.toBe('off');
  });
});

describe('холст', () => {
  it('на больших экранах число пикселей ограничено, на обычных — нет', () => {
    expect(canvasScale(1440, 900, 2)).toBe(2);
    expect(canvasScale(390, 844, 1.5)).toBe(1.5);
    const scale = canvasScale(3440, 1440, 2);
    expect(scale).toBeLessThan(1.1);
    expect(3440 * 1440 * scale * scale).toBeLessThanOrEqual(5_200_001);
  });

  it('без нужных API снега нет', () => {
    expect(snowSupported()).toBe(false);
  });
});
