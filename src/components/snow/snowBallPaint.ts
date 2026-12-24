/** Как выглядят снежок и снеговик. */

export interface BallPalette {
  light: string;
  middle: string;
  shade: string;
  rim: string;
}

export const DARK_BALL: BallPalette = {
  light: '#ffffff',
  middle: '#eef4fc',
  shade: '#b4c6e0',
  rim: 'rgba(120, 146, 186, 0.55)',
};

export const LIGHT_BALL: BallPalette = {
  light: '#ffffff',
  middle: '#eaf1fa',
  shade: '#a9bedb',
  rim: 'rgba(98, 126, 168, 0.6)',
};

export type BallRole = 'ball' | 'head' | 'body';

const COAL = '#232a36';
const CARROT = '#f2852e';
const STICK = '#7d5a3f';

/** Половина холста в радиусах: морковке, веткам и шарфу нужно место за краем кома. */
export const REACH = 2;

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function arms(ctx: CanvasRenderingContext2D, r: number) {
  ctx.strokeStyle = STICK;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.lineWidth = Math.max(1.2, r * 0.11);
    ctx.beginPath();
    ctx.moveTo(side * r * 0.75, -r * 0.2);
    ctx.lineTo(side * r * 1.75, -r * 0.85);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.beginPath();
    ctx.moveTo(side * r * 1.42, -r * 0.64);
    ctx.lineTo(side * r * 1.5, -r * 1.05);
    ctx.moveTo(side * r * 1.42, -r * 0.64);
    ctx.lineTo(side * r * 1.82, -r * 0.55);
    ctx.stroke();
  }
}

function snow(ctx: CanvasRenderingContext2D, r: number, palette: BallPalette) {
  // Слегка неровный край: комок слепили руками, а не циркулем.
  const path = new Path2D();
  const points = 28;
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * Math.PI * 2;
    const radius = r * (0.975 + Math.sin(a * 3 + 1) * 0.014 + Math.sin(a * 7) * 0.012);
    path.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  path.closePath();
  const fill = ctx.createRadialGradient(-r * 0.35, -r * 0.42, r * 0.1, 0, 0, r * 1.05);
  fill.addColorStop(0, palette.light);
  fill.addColorStop(0.55, palette.middle);
  fill.addColorStop(1, palette.shade);
  ctx.fillStyle = fill;
  ctx.fill(path);
  ctx.strokeStyle = palette.rim;
  ctx.lineWidth = 0.7;
  ctx.stroke(path);
}

/** Крупинки: по ним видно, что ком катится. */
function grains(ctx: CanvasRenderingContext2D, r: number, palette: BallPalette) {
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const far = r * (0.2 + ((i * 37) % 60) / 100);
    circle(
      ctx,
      Math.cos(a) * far,
      Math.sin(a) * far,
      r * (0.05 + (i % 3) * 0.025),
      i % 2 ? palette.light : palette.shade,
    );
  }
  ctx.globalAlpha = 1;
}

function face(ctx: CanvasRenderingContext2D, r: number, scarf: string) {
  circle(ctx, -r * 0.34, -r * 0.22, r * 0.12, COAL);
  circle(ctx, r * 0.3, -r * 0.22, r * 0.12, COAL);
  for (let i = -2; i <= 2; i++) {
    circle(ctx, i * r * 0.17, r * (0.5 - Math.abs(i) * 0.075), r * 0.06, COAL);
  }
  ctx.fillStyle = CARROT;
  ctx.beginPath();
  ctx.moveTo(-r * 0.04, -r * 0.1);
  ctx.lineTo(r * 0.98, r * 0.12);
  ctx.lineTo(-r * 0.02, r * 0.2);
  ctx.quadraticCurveTo(-r * 0.16, r * 0.05, -r * 0.04, -r * 0.1);
  ctx.fill();

  // Шарф — цветом кабинета.
  ctx.strokeStyle = scarf;
  ctx.lineCap = 'round';
  ctx.lineWidth = r * 0.34;
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, r * 0.78);
  ctx.quadraticCurveTo(0, r * 1.12, r * 0.72, r * 0.78);
  ctx.stroke();
  ctx.lineWidth = r * 0.3;
  ctx.beginPath();
  ctx.moveTo(-r * 0.42, r * 0.95);
  ctx.lineTo(-r * 0.56, r * 1.55);
  ctx.stroke();
}

/** Рисует ком с центром в (0, 0). */
export function drawBall(
  ctx: CanvasRenderingContext2D,
  r: number,
  look: { role: BallRole; arms: boolean; scarf: string; palette: BallPalette },
): void {
  if (look.arms) arms(ctx, r);
  snow(ctx, r, look.palette);
  if (look.role === 'ball') grains(ctx, r, look.palette);
  if (look.role === 'head') face(ctx, r, look.scarf);
  if (look.role === 'body') {
    for (const y of [-0.3, 0.12, 0.54]) circle(ctx, 0, r * y, Math.max(0.9, r * 0.085), COAL);
  }
}
