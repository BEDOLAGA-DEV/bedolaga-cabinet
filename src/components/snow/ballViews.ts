import type { Ball } from './snowBalls';
import { stackOf } from './snowBalls';
import { type BallPalette, type BallRole, drawBall, REACH } from './snowBallPaint';

interface BallView {
  hit: HTMLDivElement;
  canvas: HTMLCanvasElement;
  look: string;
}

/** Пальцем маленький снежок не поймать: зона касания не меньше этой. */
const TOUCH_SIZE = 40;

function accentColor(): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-accent-500')
    .trim();
  return value ? `rgb(${value})` : '#d2453f';
}

/** Снежки на странице: каждый — свой элемент, лежащий без единого кадра из JS. */
export class BallViews {
  private readonly views = new Map<Ball, BallView>();
  private readonly coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;

  constructor(
    private readonly layer: HTMLElement,
    private readonly dpr: number,
    private palette: BallPalette,
    private readonly onPress: (event: PointerEvent, ball: Ball) => void,
  ) {}

  setPalette(palette: BallPalette, balls: readonly Ball[]): void {
    this.palette = palette;
    for (const view of this.views.values()) view.look = '';
    this.sync(balls);
  }

  sync(balls: readonly Ball[]): void {
    const shown = new Set(balls);
    for (const [ball, view] of this.views) {
      if (shown.has(ball)) continue;
      this.views.delete(ball);
      view.canvas.width = 0;
      view.hit.remove();
    }
    for (const ball of balls) {
      const view = this.views.get(ball) ?? this.create(ball);
      this.paint(view, ball);
      const size = this.sizeOf(ball);
      view.hit.style.transform = `translate(${ball.x - size / 2}px, ${ball.y - size / 2}px)`;
      const turned = ball.above || ball.below ? 0 : ball.angle;
      view.canvas.style.transform = `translate(-50%, -50%) rotate(${turned}rad)`;
      view.hit.style.cursor = ball.state === 'held' ? 'grabbing' : 'grab';
    }
  }

  dispose(): void {
    this.sync([]);
  }

  private sizeOf(ball: Ball): number {
    return Math.max(ball.r * 2, this.coarse ? TOUCH_SIZE : 16);
  }

  private create(ball: Ball): BallView {
    const hit = document.createElement('div');
    hit.dataset.snowBall = '';
    Object.assign(hit.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      borderRadius: '50%',
      pointerEvents: 'auto',
      // Палец на снежке тащит снежок, а не страницу.
      touchAction: 'none',
    });
    const canvas = document.createElement('canvas');
    Object.assign(canvas.style, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      maxWidth: 'none',
      pointerEvents: 'none',
    });
    hit.appendChild(canvas);
    hit.addEventListener('pointerdown', (event) => this.onPress(event, ball));
    this.layer.appendChild(hit);
    const view = { hit, canvas, look: '' };
    this.views.set(ball, view);
    return view;
  }

  private paint(view: BallView, ball: Ball): void {
    const stack = stackOf(ball);
    const level = stack.indexOf(ball);
    let role: BallRole = 'ball';
    if (stack.length > 1) role = level === stack.length - 1 ? 'head' : 'body';
    // Руки — у кома под головой.
    const arms = stack.length > 1 && level === stack.length - 2;
    const look = `${ball.r.toFixed(1)}|${role}|${arms}`;
    if (look === view.look) return;
    view.look = look;
    const size = this.sizeOf(ball);
    view.hit.style.width = `${size}px`;
    view.hit.style.height = `${size}px`;
    view.hit.style.zIndex = String(level + 1);
    const half = Math.ceil(ball.r * REACH) + 2;
    const { canvas } = view;
    canvas.width = Math.round(half * 2 * this.dpr);
    canvas.height = canvas.width;
    canvas.style.width = `${half * 2}px`;
    canvas.style.height = `${half * 2}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, half * this.dpr, half * this.dpr);
    drawBall(ctx, ball.r, { role, arms, scarf: accentColor(), palette: this.palette });
  }
}
