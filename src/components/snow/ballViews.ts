import { GRAB_MARGIN } from './snowWorld';
import { type Ball, hasFace, radiusOf, standingOn } from './snowBalls';
import { drawArms, drawBall, drawFace, type SnowPalette } from './snowPaint';

import { keepFromBrowser } from './snowTouch';

interface BallView {
  hit: HTMLDivElement;
  canvas: HTMLCanvasElement;
  /** Снег рисуется по точкам, лицо и руки — поверх, своим холстом. */
  dress: HTMLCanvasElement;
  snow: string;
  outfit: string;
}

/** Маленький снежок не поймать: зона захвата шире него и не меньше этой. */
const TOUCH_SIZE = 64;
const MOUSE_SIZE = 36;
const TOUCH_PAD = 16;
/** Руки и шарф выходят за край кома. */
const REACH = 2.1;
const GREETING_SECONDS = 2.4;

function accentColor(): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-accent-500')
    .trim();
  return value ? `rgb(${value})` : '#d2453f';
}

function makeCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, {
    position: 'absolute',
    left: '50%',
    top: '50%',
    maxWidth: 'none',
    transform: 'translate(-50%, -50%)',
    pointerEvents: 'none',
  });
  return canvas;
}

/** Комья на странице: каждый — свой элемент, который можно взять. */
export class BallViews {
  private readonly views = new Map<Ball, BallView>();
  private readonly coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;

  constructor(
    private readonly layer: HTMLElement,
    private readonly dpr: number,
    private palette: SnowPalette,
    private readonly onPress: (event: PointerEvent, ball: Ball) => void,
  ) {}

  setPalette(palette: SnowPalette, balls: readonly Ball[]): void {
    this.palette = palette;
    for (const view of this.views.values()) {
      view.snow = '';
      view.outfit = '';
    }
    this.sync(balls, null);
  }

  sync(balls: readonly Ball[], held: Ball | null): void {
    const shown = new Set(balls);
    for (const [ball, view] of this.views) {
      if (shown.has(ball)) continue;
      this.views.delete(ball);
      view.canvas.width = 0;
      view.dress.width = 0;
      view.hit.remove();
    }
    for (const ball of balls) {
      const view = this.views.get(ball) ?? this.create(ball);
      const above = balls.find((other) => other.on === ball && other.melt === 0) ?? null;
      this.paintSnow(view, ball, above);
      this.paintOutfit(view, ball, above);
      const { style } = view.hit;
      const size = this.sizeOf(ball);
      let squash = '';
      if (ball.melt > 0) squash = ` scale(${1 + ball.melt * 0.7}, ${1 - ball.melt * 0.8})`;
      else if (ball.fresh > 0.01) {
        // Сплющен к снегу, а не к своей середине.
        const flat = ball.fresh * 0.42;
        squash = ` translateY(${radiusOf(ball) * flat}px) scale(${1 + flat * 0.8}, ${1 - flat})`;
      }
      style.width = `${size}px`;
      style.height = `${size}px`;
      style.transform = `translate(${ball.x - size / 2}px, ${ball.y - size / 2}px)${squash}`;
      style.cursor = ball === held ? 'grabbing' : 'grab';
      // Оседающий ком уходит под снег, стоящий — перед ним; верхний ком поверх нижнего.
      style.zIndex = ball.melt > 0 ? '1' : String(ball === held ? 9 : 2 + standingOn(ball).length);
      style.pointerEvents = ball.melt > 0 ? 'none' : 'auto';
    }
  }

  dispose(): void {
    this.sync([], null);
  }

  private sizeOf(ball: Ball): number {
    const pad = this.coarse ? TOUCH_PAD : GRAB_MARGIN;
    return Math.max((radiusOf(ball) + pad) * 2, this.coarse ? TOUCH_SIZE : MOUSE_SIZE);
  }

  private create(ball: Ball): BallView {
    const hit = document.createElement('div');
    hit.dataset.snowBall = '';
    Object.assign(hit.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      borderRadius: '50%',
      // Палец на снежке тащит снежок, а не страницу.
      touchAction: 'none',
    });
    keepFromBrowser(hit, () => true);
    const view = { hit, canvas: makeCanvas(), dress: makeCanvas(), snow: '', outfit: '' };
    hit.append(view.canvas, view.dress);
    hit.addEventListener('pointerdown', (event) => this.onPress(event, ball));
    this.layer.appendChild(hit);
    this.views.set(ball, view);
    return view;
  }

  /** Холст со стороной 2 × half и началом координат в центре кома. */
  private prepare(canvas: HTMLCanvasElement, half: number): CanvasRenderingContext2D | null {
    const size = Math.round(half * 2 * this.dpr);
    if (canvas.width !== size) {
      canvas.width = size;
      canvas.height = size;
      canvas.style.width = `${half * 2}px`;
      canvas.style.height = `${half * 2}px`;
    }
    const ctx = canvas.getContext('2d');
    ctx?.setTransform(this.dpr, 0, 0, this.dpr, half * this.dpr, half * this.dpr);
    ctx?.clearRect(-half, -half, half * 2, half * 2);
    return ctx;
  }

  private paintSnow(view: BallView, ball: Ball, above: Ball | null): void {
    // Поворот — ступенями: перерисовывать ком на каждый градус незачем.
    const angle = Math.round(ball.angle * 7) / 7;
    const radius = Math.max(1, Math.round(radiusOf(ball) * 2) / 2);
    const top = above ? { radius: Math.round(radiusOf(above) * 2) / 2 } : null;
    const look = `${radius}|${angle}|${top?.radius}`;
    if (look === view.snow) return;
    view.snow = look;
    const ctx = this.prepare(view.canvas, Math.ceil(radius * 1.08) + 1);
    if (ctx) drawBall(ctx, { radius, angle, seed: ball.seed, above: top }, this.dpr, this.palette);
  }

  private paintOutfit(view: BallView, ball: Ball, above: Ball | null): void {
    const face = hasFace(ball) && ball.melt === 0;
    const arms = above !== null && hasFace(above);
    const seconds = face ? ball.headTime : arms ? above.headTime : 0;
    const age = Math.min(GREETING_SECONDS, Math.max(0, seconds - 0.25));
    const step = (value: number) => Math.round(value * 10) / 10;
    const gaze = { x: step(ball.gaze.x), y: step(ball.gaze.y) };
    const radius = Math.round(radiusOf(ball) * 2) / 2;
    const tall = face && standingOn(ball).length > 2;
    let look = '';
    if (face) look = `${radius}|${gaze.x}|${gaze.y}|${age.toFixed(2)}|${tall}`;
    else if (arms) look = `${radius}|${age.toFixed(2)}`;
    if (look === view.outfit) return;
    view.outfit = look;
    if (!look) {
      view.dress.width = 0;
      return;
    }
    const ctx = this.prepare(view.dress, Math.ceil(radius * REACH) + 8);
    if (!ctx) return;
    // Шарф — цветом кабинета, у снеговика в полный рост.
    if (face) drawFace(ctx, { radius, gaze, age, scarf: tall ? accentColor() : null });
    else drawArms(ctx, radius, age, this.palette.twig);
  }
}
