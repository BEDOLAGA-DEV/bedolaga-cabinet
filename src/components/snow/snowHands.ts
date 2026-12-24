/** Руки: взять снег с карточки или снежок, скатать, бросить, поставить. */
import type { Ball, Ground, Splash } from './snowBalls';
import {
  alignStack,
  createBall,
  followGrounds,
  grab,
  groundUnder,
  MIN_BALL,
  release,
  rollUp,
  stackOf,
  stepBalls,
} from './snowBalls';
import { BallViews } from './ballViews';
import type { BallPalette } from './snowBallPaint';
import { COLUMN_WIDTH, brushPile, brushPoints, heightAt } from './snowPile';
import type { Surface } from './surfaceTracker';

/** Меньше — это нажатие, а не перетаскивание: клик достаётся интерфейсу. */
const DRAG_FROM = 5;
const CLICKABLE = 'a, button, input, select, textarea, label, summary, [role="button"], [tabindex]';

interface Press {
  id: number;
  startX: number;
  startY: number;
  /** null — взялись за снег, ком появится, когда потянут. */
  ball: Ball | null;
  dragging: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  time: number;
}

export interface HandsOptions {
  layer: HTMLElement;
  dpr: number;
  compact: boolean;
  maxHeight: number;
  palette: BallPalette;
  surfaces: () => readonly Surface[];
  onSplash: (splash: Splash) => void;
  /** Снег снят или началось движение: пора рисовать. */
  onChange: () => void;
}

/** Нажали, но не потянули: отдаём нажатие тому, что под снегом. */
function passClick(layer: HTMLElement, x: number, y: number): void {
  const under = document.elementsFromPoint(x, y).find((element) => !layer.contains(element));
  const target = under?.closest<HTMLElement>(CLICKABLE) ?? (under as HTMLElement | undefined);
  target?.focus?.({ preventScroll: true });
  target?.click?.();
}

export class SnowHands {
  private readonly balls: Ball[] = [];
  private readonly views: BallViews;
  private readonly maxBall: number;
  private readonly maxBalls: number;
  private press: Press | null = null;
  private readonly abort = new AbortController();

  constructor(private readonly options: HandsOptions) {
    this.maxBall = options.compact ? 17 : 22;
    this.maxBalls = options.compact ? 12 : 20;
    this.views = new BallViews(options.layer, options.dpr, options.palette, (event, ball) =>
      this.onPress(event, ball),
    );
    const { signal } = this.abort;
    window.addEventListener('pointermove', this.onMove, { passive: true, signal });
    window.addEventListener('pointerup', this.onUp, { passive: true, signal });
    window.addEventListener('pointercancel', this.onUp, { passive: true, signal });
  }

  get holding(): boolean {
    return this.press !== null;
  }

  /** Есть чему двигаться. */
  get moving(): boolean {
    return this.balls.some(({ state }) => state === 'flying' || state === 'rolling');
  }

  setPalette(palette: BallPalette): void {
    this.views.setPalette(palette, this.balls);
  }

  dispose(): void {
    this.abort.abort();
    this.views.dispose();
    this.balls.length = 0;
  }

  /** Нажали на снег карточки. */
  pressPile(event: PointerEvent): void {
    this.onPress(event, null);
  }

  step(seconds: number): void {
    if (!this.moving) return;
    const { layer } = this.options;
    const world = { width: layer.clientWidth, height: layer.clientHeight };
    for (const splash of stepBalls(this.balls, this.grounds(), seconds, world)) {
      this.options.onSplash(splash);
    }
    this.views.sync(this.balls);
  }

  /** Карточки переехали или ушли со страницы. */
  onMeasure(): void {
    if (this.balls.length === 0) return;
    const gone = followGrounds(
      this.balls,
      this.grounds(),
      (element) => !(element as Element).isConnected,
    );
    this.remove(gone);
    this.views.sync(this.balls);
  }

  private grounds(): readonly Ground[] {
    return this.options.surfaces();
  }

  private remove(gone: readonly Ball[]): void {
    for (const ball of gone) {
      const index = this.balls.indexOf(ball);
      if (index >= 0) this.balls.splice(index, 1);
    }
  }

  private toPage(x: number, y: number): { x: number; y: number } {
    const origin = this.options.layer.getBoundingClientRect();
    return { x: x - origin.left, y: y - origin.top };
  }

  private onPress(event: PointerEvent, ball: Ball | null): void {
    if (this.press || event.button !== 0) return;
    // Без этого браузер начал бы выделять текст под снегом.
    event.preventDefault();
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    this.press = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      ball,
      dragging: false,
      ...this.toPage(event.clientX, event.clientY),
      vx: 0,
      vy: 0,
      time: performance.now(),
    };
  }

  private readonly onMove = (event: PointerEvent) => {
    const { press } = this;
    if (!press || press.id !== event.pointerId) return;
    if (!press.dragging) {
      if (Math.hypot(event.clientX - press.startX, event.clientY - press.startY) < DRAG_FROM)
        return;
      press.dragging = true;
      if (press.ball) grab(press.ball);
      else {
        press.ball = createBall(press.x, press.y, MIN_BALL);
        this.balls.push(press.ball);
        this.dropOldest();
      }
    }
    const ball = press.ball as Ball;
    const from = { x: press.x, y: press.y };
    const to = this.toPage(event.clientX, event.clientY);
    const now = performance.now();
    const seconds = Math.max(0.004, (now - press.time) / 1000);
    // Скорость броска — сглаженная: последнее событие перед отпусканием бывает почти нулевым.
    press.vx += ((to.x - from.x) / seconds - press.vx) * 0.45;
    press.vy += ((to.y - from.y) / seconds - press.vy) * 0.45;
    press.x = to.x;
    press.y = to.y;
    press.time = now;

    this.gather(ball, from, to);
    ball.x = to.x;
    ball.y = this.restingHeight(ball, to);
    if (!ball.above) ball.angle += (to.x - from.x) / Math.max(6, ball.r);
    alignStack(ball);
    this.views.sync(this.balls);
    this.options.onChange();
  };

  private readonly onUp = (event: PointerEvent) => {
    const { press } = this;
    if (!press || press.id !== event.pointerId) return;
    this.press = null;
    if (!press.dragging) {
      if (event.type === 'pointerup') {
        passClick(this.options.layer, event.clientX, event.clientY);
      }
      return;
    }
    const ball = press.ball as Ball;
    // Подержали и отпустили — ставят, а не бросают.
    const still = performance.now() - press.time > 70 || event.type === 'pointercancel';
    release(ball, still ? 0 : press.vx, still ? 0 : press.vy);
    this.views.sync(this.balls);
    this.options.onChange();
  };

  /** Ком катится по карточке, а не проваливается в неё, пока указатель у самого края. */
  private restingHeight(ball: Ball, to: { x: number; y: number }): number {
    const near = groundUnder(this.grounds(), to.x, to.y - 16, to.y + ball.r);
    return near ? Math.min(to.y, near.line - ball.r) : to.y;
  }

  /** Весь снег, через который протащили ком, налипает на него. */
  private gather(ball: Ball, from: { x: number; y: number }, to: { x: number; y: number }): void {
    if (ball.above || ball.r >= this.maxBall) return;
    const reach = Math.max(9, ball.r);
    let area = 0;
    for (const surface of this.options.surfaces()) {
      if (surface.scale === 0) continue;
      const box = { ...surface, bottom: surface.top };
      const height = this.options.maxHeight * surface.scale + ball.r;
      for (const x of brushPoints(box, height, from, to, reach)) {
        for (const lump of brushPile(surface.pile, x, reach)) {
          area += lump.amount * surface.scale * COLUMN_WIDTH;
        }
      }
    }
    if (area > 0) rollUp(ball, area, this.maxBall);
  }

  /** Снежков на странице немного: самый старый одиночный тает. */
  private dropOldest(): void {
    if (this.balls.length <= this.maxBalls) return;
    const oldest =
      this.balls.find((ball) => ball.state === 'resting' && !ball.above) ?? this.balls[0];
    if (oldest !== this.press?.ball) this.remove(stackOf(oldest));
  }
}

/** Есть ли под точкой снег, за который можно взяться. */
export function hasSnow(surface: Surface, x: number): boolean {
  return heightAt(surface.pile, x - surface.left) * surface.scale > 1;
}
