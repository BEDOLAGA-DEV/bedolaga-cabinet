/** Отрисовка снега: спрайты снежинок и контур сугроба. */
import { CLUMPS } from './snowFlakes';
import { COLUMN_WIDTH, cornerDrop, type SnowPile } from './snowPile';

export interface SnowPalette {
  flake: string;
  /** Контур и тень: на светлом фоне белый снег иначе не виден. */
  edge: string;
  top: string;
  bottom: string;
}

export const DARK_PALETTE: SnowPalette = {
  flake: '255, 255, 255',
  edge: 'rgba(226, 236, 250, 0.16)',
  top: 'rgba(255, 255, 255, 0.97)',
  bottom: 'rgba(222, 232, 246, 0.95)',
};

export const LIGHT_PALETTE: SnowPalette = {
  flake: '146, 166, 196',
  edge: 'rgba(112, 138, 176, 0.34)',
  top: 'rgba(255, 255, 255, 1)',
  bottom: 'rgba(206, 221, 240, 1)',
};

export interface FlakeSprites {
  /** Мягкая точка осыпи. */
  dot: HTMLCanvasElement;
  /** По номеру из `Flake.sprite`. */
  flakes: HTMLCanvasElement[];
}

const SPRITE = 48;

function sprite(paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE;
  canvas.height = SPRITE;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.translate(SPRITE / 2, SPRITE / 2);
    paint(ctx);
  }
  return canvas;
}

function softDot(ctx: CanvasRenderingContext2D, rgb: string, core: number, strength: number) {
  const half = SPRITE / 2;
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, half);
  glow.addColorStop(0, `rgba(${rgb}, ${strength})`);
  glow.addColorStop(core, `rgba(${rgb}, ${strength * 0.9})`);
  glow.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(-half, -half, SPRITE, SPRITE);
}

/** Хлопье — слипшиеся комочки: у каждого номера своя неправильная форма. */
function clump(ctx: CanvasRenderingContext2D, rgb: string, seed: number, soft = 1) {
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4 + seed * 1.7;
    const far = i === 0 ? 0 : 5 + ((i * 7 + seed * 5) % 9);
    const radius = (5 + ((i * 5 + seed * 3) % 5)) * soft;
    const x = Math.cos(angle) * far;
    const y = Math.sin(angle) * far * (0.7 + seed * 0.08);
    const puff = ctx.createRadialGradient(x, y, 0, x, y, radius);
    puff.addColorStop(0, `rgba(${rgb}, ${0.95 / soft})`);
    puff.addColorStop(0.5, `rgba(${rgb}, ${0.7 / soft})`);
    puff.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = puff;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
}

function crystal(ctx: CanvasRenderingContext2D, rgb: string) {
  ctx.strokeStyle = `rgba(${rgb}, 1)`;
  ctx.lineCap = 'round';
  // Шесть лучей с двумя парами веточек — обычный ледяной кристалл.
  for (let arm = 0; arm < 6; arm++) {
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -21);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, -19);
    ctx.lineTo(0, -13);
    ctx.lineTo(6, -19);
    ctx.moveTo(-4, -11);
    ctx.lineTo(0, -7);
    ctx.lineTo(4, -11);
    ctx.stroke();
    ctx.rotate(Math.PI / 3);
  }
}

export function createSprites(palette: SnowPalette): FlakeSprites {
  const rgb = palette.flake;
  const clumps = Array.from({ length: CLUMPS }, (_, i) => sprite((ctx) => clump(ctx, rgb, i)));
  return {
    dot: sprite((ctx) => softDot(ctx, rgb, 0.45, 1)),
    flakes: [
      ...clumps,
      // Ближние хлопья не в фокусе: та же форма, но расплывшаяся.
      sprite((ctx) => clump(ctx, rgb, 2, 1.5)),
      sprite((ctx) => crystal(ctx, rgb)),
    ],
  };
}

/** Контур сугроба: сверху — сглаженные колонки, снизу — край карточки с её скруглением. */
function outline(pile: SnowPile, scale: number, grow: number): Path2D {
  const path = new Path2D();
  const { heights, width, radius } = pile;
  const last = heights.length - 1;
  const xAt = (i: number) => (i === last ? width : i * COLUMN_WIDTH);
  const yAt = (i: number) => {
    const height = heights[i] * scale;
    // Кромка тает вместе со снегом: на голом крае не остаётся полоски.
    return cornerDrop(xAt(i), width, radius) - height - grow * Math.min(1, height);
  };

  path.moveTo(0, cornerDrop(0, width, radius));
  path.lineTo(0, yAt(0));
  for (let i = 1; i <= last; i++) {
    const x = xAt(i - 1);
    const y = yAt(i - 1);
    path.quadraticCurveTo(x, y, (x + xAt(i)) / 2, (y + yAt(i)) / 2);
  }
  path.lineTo(width, yAt(last));
  for (let i = last; i >= 0; i--) {
    // Снег чуть заходит на рамку карточки, иначе между ними видна щель.
    // Местами свисает чуть ниже — ровная нижняя линия читалась бы как наклейка.
    const x = xAt(i);
    const sag = 1.7 + Math.sin(x / 17 + width) * 0.7 + Math.sin(x / 41) * 0.8;
    const lap = Math.min(sag, heights[i] * scale * 0.5);
    path.lineTo(x, cornerDrop(x, width, radius) + lap);
  }
  path.closePath();
  return path;
}

/** Рисует сугроб в координатах карточки: (0, 0) — её левый верхний угол. */
export function drawPile(
  ctx: CanvasRenderingContext2D,
  pile: SnowPile,
  scale: number,
  maxHeight: number,
  palette: SnowPalette,
): void {
  // Две тонкие полупрозрачные кромки: край снега мягкий, а не вырезанный.
  ctx.fillStyle = palette.edge;
  ctx.fill(outline(pile, scale, 1.6));
  ctx.fill(outline(pile, scale, 0.7));
  const gradient = ctx.createLinearGradient(0, -maxHeight, 0, 3);
  gradient.addColorStop(0, palette.top);
  gradient.addColorStop(0.35, palette.top);
  gradient.addColorStop(1, palette.bottom);
  ctx.fillStyle = gradient;
  ctx.fill(outline(pile, scale, 0));
}
