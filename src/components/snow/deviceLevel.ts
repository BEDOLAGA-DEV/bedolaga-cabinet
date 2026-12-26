/**
 * Сколько снега потянет устройство. Чистые функции: разбор User-Agent, стартовый
 * уровень, шаг вниз и размер холста.
 */
import { safeSession } from '@/utils/safeStorage';

/**
 * full — всё; light и sparse — меньше снежинок и DPR 1; static — только
 * неподвижные сугробы без анимации. Ниже не опускаемся: они почти ничего не стоят.
 */
const LEVELS = ['full', 'light', 'sparse', 'static'] as const;
export type SnowLevel = (typeof LEVELS)[number];

export type PerformanceClass = 'LOW' | 'AVERAGE' | 'HIGH';

const STORAGE_KEY = 'snow_level';

/**
 * Класс устройства, который Telegram для Android дописывает в User-Agent:
 * `Telegram-Android/11.3.3 (Google sdk_gphone64_arm64; Android 14; SDK 34; LOW)`
 * (core.telegram.org/bots/webapps, «Additional Data in User-Agent»).
 * В названии модели бывают скобки и точки с запятой, поэтому опора — на хвост.
 */
export function telegramPerformanceClass(userAgent: string): PerformanceClass | null {
  const match = /Telegram-Android\/\S+ \(.*; ?SDK \d+; ?(LOW|AVERAGE|HIGH)\)/.exec(userAgent);
  return match ? (match[1] as PerformanceClass) : null;
}

export function startingLevel(device: {
  userAgent: string;
  cores?: number;
  memory?: number;
}): SnowLevel {
  const performanceClass = telegramPerformanceClass(device.userAgent);
  const { cores = 8, memory = 8 } = device;
  // Два ядра или 2 ГБ памяти: замер на таком Android показал, что полноэкранный
  // холст рвёт прокрутку при любом числе снежинок, а неподвижный снег — нет.
  if (performanceClass === 'LOW' || cores <= 2 || memory <= 2) return 'static';
  const modest = cores <= 4 || memory <= 4;
  return performanceClass === 'AVERAGE' || modest ? 'light' : 'full';
}

export function lowerLevel(level: SnowLevel): SnowLevel {
  return LEVELS[Math.min(LEVELS.length - 1, LEVELS.indexOf(level) + 1)];
}

/** Уровень на эту страницу: не выше того, до которого уже снизились в этой сессии. */
export function currentLevel(): SnowLevel {
  const { userAgent, hardwareConcurrency, deviceMemory } = navigator as Navigator & {
    deviceMemory?: number;
  };
  const start = startingLevel({ userAgent, cores: hardwareConcurrency, memory: deviceMemory });
  const stored = LEVELS.indexOf(safeSession.getItem(STORAGE_KEY) as SnowLevel);
  return LEVELS[Math.max(LEVELS.indexOf(start), stored)];
}

export function rememberLevel(level: SnowLevel): void {
  safeSession.setItem(STORAGE_KEY, level);
}

/** 1440×900 на Retina: дальше холст растёт только в CSS, а не в пикселях. */
const MAX_CANVAS_PIXELS = 5_200_000;

export function canvasScale(
  width: number,
  height: number,
  dpr: number,
  maxPixels = MAX_CANVAS_PIXELS,
): number {
  const area = Math.max(1, width * height);
  return Math.min(dpr, Math.sqrt(maxPixels / area));
}

/** Старые WebView: без любого из этих API снега просто нет. */
export function snowSupported(): boolean {
  return (
    typeof Path2D === 'function' &&
    typeof IntersectionObserver === 'function' &&
    typeof ResizeObserver === 'function' &&
    typeof MutationObserver === 'function' &&
    typeof PointerEvent === 'function'
  );
}
