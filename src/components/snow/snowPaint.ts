/** Как выглядит снег: матовый, с бумажным зерном. Крошки, сугроб и комья. */
import { CHIPS, type FlakeLook } from './snowFlakes';
import { clamp, type SnowField, smoothstep } from './snowField';

type Rgb = readonly [number, number, number];

export interface SnowPalette extends FlakeLook {
  flake: string;
  /** Прозрачность дальних и ближних снежинок. */
  far: number;
  close: number;
  amount: number;
  crumb: string;
  snow: Rgb;
  /** Тень — не сплошная, а точками зерна. */
  ink: Rgb;
  shadow: number;
  /** Кромка: на светлом фоне белый снег без неё не виден. */
  edge: number;
  /** Веточки: на тёмном фоне чёрные не видны. */
  twig: string;
}

export const DARK_PALETTE: SnowPalette = {
  flake: 'rgb(255, 255, 255)',
  far: 0.4,
  close: 0.68,
  size: 1,
  speed: 1,
  amount: 1,
  crumb: 'rgb(232, 232, 230)',
  snow: [232, 232, 230],
  ink: [116, 118, 124],
  shadow: 0.34,
  edge: 0,
  twig: '#8d7763',
};

export const LIGHT_PALETTE: SnowPalette = {
  flake: 'rgb(164, 188, 222)',
  far: 0.85,
  close: 1,
  size: 1.25,
  speed: 1.5,
  amount: 1.7,
  crumb: 'rgb(208, 222, 242)',
  snow: [252, 253, 255],
  ink: [134, 160, 202],
  shadow: 0.46,
  edge: 0.42,
  twig: '#5b4a3e',
};

export const CARROT = '#dd7a45';
export const COAL = '#3b3b3a';

// ── Зерно ───────────────────────────────────────────────────────────────

const TILE = 256;
let grainTile: Float32Array | null = null;

/** Мягкий шум 0…1: у каждой точки свой порог, с которого её накрывает тень. */
function grain(): Float32Array {
  if (grainTile) return grainTile;
  let seed = 7;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 8) / 2 ** 24;
  };
  const raw = new Float32Array(TILE * TILE).map(random);
  const at = (x: number, y: number) => raw[(y & (TILE - 1)) * TILE + (x & (TILE - 1))];
  grainTile = new Float32Array(TILE * TILE).map((_, i) => {
    const x = i % TILE;
    const y = Math.floor(i / TILE);
    const soft = (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1) + at(x, y)) / 5;
    return clamp((soft * 0.75 + at(x, y) * 0.25 - 0.5) * 1.7 + 0.5, 0, 1);
  });
  return grainTile;
}

/** Доля краски в точке: тень глубины `shade`, раздробленная зерном. */
function stipple(noise: number, shade: number): number {
  return smoothstep(-0.12, 0.3, shade - noise * 0.8) + (1 - noise) * 0.1;
}

function paintPixel(
  data: Uint8ClampedArray,
  at: number,
  palette: SnowPalette,
  ink: number,
  cover: number,
): void {
  const share = clamp(ink, 0, 1);
  for (let c = 0; c < 3; c++) {
    data[at + c] = palette.snow[c] + (palette.ink[c] - palette.snow[c]) * share;
  }
  data[at + 3] = 255 * cover;
}

// ── Крошки ──────────────────────────────────────────────────────────────

const SPRITE = 32;
const BLOB = 0.36;

/** Бесформенный комочек: круг, помятый парой волн. */
function chip(color: string, seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE;
  canvas.height = SPRITE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.translate(SPRITE / 2, SPRITE / 2);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let a = 0; a < Math.PI * 2; a += 0.35) {
    const dent = 0.2 * Math.sin(2 * a + seed * 2.3) + 0.12 * Math.sin(3 * a + seed * 5.1);
    const radius = SPRITE * BLOB * (1 + dent);
    ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  ctx.fill();
  return canvas;
}

export interface ChipSprites {
  flakes: HTMLCanvasElement[];
  crumbs: HTMLCanvasElement[];
}

/** Половина стороны картинки для крошки радиуса 1. */
export const CHIP_HALF = 0.5 / BLOB;

export function createSprites(palette: SnowPalette): ChipSprites {
  const make = (color: string) => Array.from({ length: CHIPS }, (_, i) => chip(color, i + 1));
  return { flakes: make(palette.flake), crumbs: make(palette.crumb) };
}

// ── Сугроб ──────────────────────────────────────────────────────────────

/** Насколько толстая шапка выступает за бока карточки. */
export const OVERHANG = 6;
/** Насколько снег свешивается через край карточки. */
export const LIP = 9;

function lipAt(x: number, height: number): number {
  const heavy = smoothstep(3, 26, height);
  const wave = 0.6 + 0.24 * Math.sin(x / 19 + 1.3 * Math.sin(x / 61)) + 0.16 * Math.sin(x / 7.3);
  return Math.min(1.4, height * 0.6) + heavy * wave * (LIP - 2);
}

/** Край толстой шапки растянут наружу: какому месту сугроба отвечает точка холста. */
function overhang(field: SnowField): (x: number) => number {
  const { width, depth } = field;
  const span = Math.min(60, width / 3);
  const inner = Math.min(width - 1, Math.round(span * 0.6));
  const left = OVERHANG * smoothstep(5, 22, depth[inner]);
  const right = OVERHANG * smoothstep(5, 22, depth[width - 1 - inner]);
  return (x) => {
    if (x < span) return span - (span - x) * (span / (span + left));
    const fromRight = width - x;
    if (fromRight < span) return width - span + (span - fromRight) * (span / (span + right));
    return x;
  };
}

/**
 * Рисует столбцы сугроба от `from` до `to`. Верх холста — `above` пикселей над
 * краем карточки. По точкам, а не контуром: зерно и тени иначе не получить.
 */
export function drawField(
  ctx: CanvasRenderingContext2D,
  field: SnowField,
  view: { dpr: number; above: number; from: number; to: number },
  palette: SnowPalette,
): void {
  const { dpr, above } = view;
  const { depth, ridge, drop, width } = field;
  const caps = overhang(field);
  const rows = ctx.canvas.height;
  const first = Math.max(0, Math.floor(view.from * dpr));
  const last = Math.min(ctx.canvas.width, Math.ceil((view.to + 1 + OVERHANG * 2) * dpr));
  if (last <= first || rows === 0) return;
  const image = ctx.createImageData(last - first, rows);
  const { data } = image;
  const noise = grain();
  const heightAt = (x: number) => {
    const i = clamp(Math.floor(x), 0, width - 1);
    const j = Math.min(width - 1, i + 1);
    const a = Math.max(depth[i], ridge[i]);
    return a + (Math.max(depth[j], ridge[j]) - a) * clamp(x - i, 0, 1);
  };

  const dropAt = (x: number) => {
    const at = clamp(x, 0, width - 1);
    const i = Math.floor(at);
    return drop[i] + (drop[Math.min(width - 1, i + 1)] - drop[i]) * (at - i);
  };

  for (let px = first; px < last; px++) {
    const outer = (px + 0.5) / dpr - OVERHANG;
    const x = caps(outer);
    if (x < 0 || x > width) continue;
    let height = heightAt(x);
    if (height < 0.2) continue;
    // Верх чуть шершавый: идеально гладкая линия выглядела бы пластиком.
    const rough = noise[(px >> 2) & 255] + noise[TILE * 9 + ((px >> 1) & 255)] - 1;
    const lump = Math.abs(Math.sin(x / 12.5 + 1.1 * Math.sin(x / 47))) ** 0.8 - 0.5;
    height += rough * 0.4 * Math.min(1, height / 5) + lump * 1.5 * smoothstep(6, 24, height);
    const edge = dropAt(x);
    const lip = lipAt(x, height);
    const base = dropAt(outer);
    const top = (above + edge - height) * dpr;
    const bottom = (above + base + lip) * dpr;
    const near = (heightAt(x - 4) - heightAt(x + 4)) / 8;
    const wide = (heightAt(x - 13) - heightAt(x + 13)) / 26;
    // Свет слева сверху: правые склоны темнее.
    const slope = smoothstep(-0.25, 1.1, near * 0.35 + wide * 0.65) * 0.62 - 0.06;
    const bulk = smoothstep(4, 24, height);

    for (let py = Math.max(0, Math.floor(top)); py < Math.min(rows, Math.ceil(bottom)); py++) {
      const cover = clamp(py + 1 - top, 0, 1) * clamp(bottom - py, 0, 1);
      if (cover <= 0) continue;
      const below = (py + 0.5 - top) / dpr;
      const hang = (bottom - py - 0.5) / dpr;
      const shade =
        0.05 +
        slope * smoothstep(0, 9, below) +
        bulk * 0.32 * (1 - smoothstep(0, 8, hang)) +
        bulk * 0.12 * smoothstep(6, 34, below);
      const spot = noise[(py & 255) * TILE + (px & 255)];
      const rim = palette.edge * Math.max(1 - below / 1.3, 1 - hang / 1.3, 0);
      const at = (py * image.width + px - first) * 4;
      paintPixel(data, at, palette, stipple(spot, shade) * palette.shadow + rim, cover);
    }
  }
  ctx.putImageData(image, first, 0);
}

// ── Ком ─────────────────────────────────────────────────────────────────

export interface BallLook {
  radius: number;
  seed: number;
  angle: number;
  /** Ком сверху: в месте касания тень. */
  above: { radius: number } | null;
}

export function drawBall(
  ctx: CanvasRenderingContext2D,
  look: BallLook,
  dpr: number,
  palette: SnowPalette,
) {
  const { radius: r, seed, angle, above } = look;
  const size = ctx.canvas.width;
  const image = ctx.createImageData(size, size);
  const noise = grain();
  const half = size / 2;
  const shift = Math.floor(seed * 40);
  const reach = r * 1.08;
  for (let py = 0; py < size; py++) {
    const y = (py + 0.5 - half) / dpr;
    if (Math.abs(y) > reach) continue;
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5 - half) / dpr;
      const distance = Math.hypot(x, y);
      if (distance > reach) continue;
      const a = Math.atan2(y, x) - angle;
      // Слеплен руками: чуть неровный, и при качении это видно.
      const rim = r * (1 + 0.017 * Math.sin(3 * a + seed) + 0.009 * Math.sin(5 * a + seed * 2));
      const cover = clamp((rim - distance) * dpr + 0.5, 0, 1);
      if (cover === 0) continue;
      const lit = Math.hypot(x / r + 0.34, y / r + 0.36);
      let shade = 0.03 + 0.34 * smoothstep(0.75, 1.42, lit) + 0.2 * smoothstep(1.05, 1.45, lit);
      if (above) {
        const gap = Math.hypot(x - above.radius * 0.18, y + r * 0.84 + above.radius * 0.84);
        shade += 0.5 * (1 - smoothstep(1, 1.4, gap / above.radius));
      }
      const spot = noise[((py + shift) & 255) * TILE + ((px + shift * 3) & 255)];
      const line = palette.edge * Math.max(0, 1 - (rim - distance) / 1.2);
      const ink = stipple(spot, shade) * palette.shadow + line;
      paintPixel(image.data, (py * size + px) * 4, palette, ink, cover);
    }
  }
  ctx.putImageData(image, 0, 0);
}

export interface FaceLook {
  radius: number;
  gaze: { x: number; y: number };
  /** Секунд с появления лица. */
  age: number;
  scarf: string | null;
}

/** Выскакивает с лёгким перелётом. */
const pop = (age: number) => 1 - Math.exp(-7 * age) * Math.cos(14 * age);

/** Лицо в координатах головы: (0, 0) — её центр. */
export function drawFace(ctx: CanvasRenderingContext2D, look: FaceLook): void {
  const { radius: r, gaze, age, scarf } = look;
  if (scarf) drawScarf(ctx, r, scarf, Math.min(1, age * 5));
  const scale = Math.max(0, pop(age));
  // В покое смотрит чуть вправо, а не в упор.
  const turn = 0.12 + gaze.x * 0.75;
  const x = turn * r * 0.26;
  const y = r * (gaze.y * 0.1 - 0.02);

  ctx.fillStyle = COAL;
  const eye = Math.min(r, 6 + r * 0.45) * 0.125 * scale;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const squeeze = 1 - Math.max(0, side * turn) * 0.25;
    ctx.ellipse(x + side * r * 0.32, y - r * 0.3, eye * squeeze, eye * 1.12, side * 0.2, 0, 7);
    ctx.fill();
  }

  const long = Math.min(r, 6 + r * 0.45) * 0.86 * scale;
  const way = turn < 0 ? -1 : 1;
  const tip = way * long * Math.max(0.2, Math.abs(turn));
  const thick = long * 0.17;
  ctx.fillStyle = CARROT;
  ctx.beginPath();
  ctx.moveTo(x - way * thick * 0.7, y - thick * 0.75);
  ctx.quadraticCurveTo(
    x + tip * 0.45,
    y - thick * 1.1,
    x + tip,
    y + thick * 0.35 + gaze.y * long * 0.16,
  );
  ctx.quadraticCurveTo(x + tip * 0.4, y + thick * 1.25, x - way * thick * 0.4, y + thick);
  ctx.quadraticCurveTo(
    x - way * thick * 1.3,
    y + thick * 0.2,
    x - way * thick * 0.7,
    y - thick * 0.75,
  );
  ctx.fill();
}

function drawScarf(ctx: CanvasRenderingContext2D, r: number, color: string, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = r * 0.36;
  ctx.beginPath();
  ctx.moveTo(-r * 0.7, r * 0.78);
  ctx.quadraticCurveTo(0, r * 1.02, r * 0.7, r * 0.76);
  ctx.stroke();
  // Хвост отброшен вбок, под узлом — тень.
  ctx.lineCap = 'butt';
  ctx.lineWidth = r * 0.42;
  ctx.beginPath();
  ctx.moveTo(r * 0.36, r * 0.9);
  ctx.quadraticCurveTo(r * 0.42, r * 1.4, r * 0.62, r * 1.95);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.moveTo(r * 0.14, r * 1.13);
  ctx.quadraticCurveTo(r * 0.38, r * 1.16, r * 0.6, r * 1.04);
  ctx.stroke();
  ctx.restore();
}

/** Руки-веточки; первые пару секунд снеговик машет правой. */
export function drawArms(
  ctx: CanvasRenderingContext2D,
  r: number,
  age: number,
  color: string,
): void {
  const long = (4.5 + r * 0.42) * Math.max(0, pop(age));
  const greeting = Math.sin(Math.min(1, age / 1.9) * Math.PI) * (0.3 + 0.26 * Math.sin(age * 15));
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.3, Math.min(2, r * 0.08));
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.86, -r * 0.24);
    ctx.scale(side, 1);
    ctx.rotate(-0.5 - (side > 0 ? greeting : 0));
    ctx.beginPath();
    ctx.moveTo(-r * 0.05, 0);
    ctx.quadraticCurveTo(long * 0.5, long * 0.1, long, -long * 0.04);
    ctx.moveTo(long * 0.62, long * 0.04);
    ctx.lineTo(long * 0.86, -long * 0.26);
    ctx.stroke();
    ctx.restore();
  }
}
