import { getMobileDpr } from '@/hooks/useAnimationLoop';
import { canvasScale, lowerLevel, type SnowLevel } from './deviceLevel';
import { FrameWatch, isSlowWindow } from './frameWatch';
import { watchPageActivity } from './pageActivity';
import { PileViews } from './pileViews';
import { BallViews } from './ballViews';
import type { Ball, Point } from './snowBalls';
import {
  blow,
  createFlake,
  type Flake,
  flakeBudget,
  flakeSize,
  type Gust,
  moveFlake,
} from './snowFlakes';
import {
  CARROT,
  CHIP_HALF,
  type ChipSprites,
  COAL,
  createSprites,
  DARK_PALETTE,
  LIGHT_PALETTE,
  type SnowPalette,
} from './snowPaint';
import { createSurfaceTracker, type SurfaceTracker } from './surfaceTracker';
import { heldAt, nextTouchMode, SCOOP_AFTER_MS, type TouchMode } from './snowTouch';
import { SnowWorld } from './snowWorld';

const COMPACT_WIDTH = 768;
/** Сугробы растут медленно: десяти пересчётов в секунду достаточно. */
const PILE_TICK_MS = 100;
/** Меньше и быстрее — это нажатие, а не игра со снегом: клик достаётся интерфейсу. */
const TAP_MOVE = 5;
const TAP_MS = 350;
const CLICKABLE = 'a, button, input, select, textarea, label, summary, [role="button"], [tabindex]';
/** Неподвижный снег проверяется один раз: спустя паузу, по стольким миллисекундам кадров. */
const STATIC_CHECK_DELAY_MS = 3000;
const STATIC_CHECK_MS = 2500;

const isLight = () => document.documentElement.classList.contains('light');
const isAnimated = (level: SnowLevel) => level !== 'static' && level !== 'off';

/** Нажали, но не потянули: отдаём нажатие тому, что под снегом. */
function passClick(layer: HTMLElement, x: number, y: number): void {
  const under = document.elementsFromPoint(x, y).find((element) => !layer.contains(element));
  const target = under?.closest<HTMLElement>(CLICKABLE) ?? (under as HTMLElement | undefined);
  target?.focus?.({ preventScroll: true });
  target?.click?.();
}

interface Press {
  id: number;
  x: number;
  y: number;
  time: number;
  holding: boolean;
  /** Чем занят палец; у мыши — null. */
  touch: TouchMode | null;
  /** На этой высоте палец катит снег, даже если сам идёт чуть выше или ниже. */
  line: number | null;
}

export interface SceneLayers {
  /** Снежинки и осыпь, закреплён на экране. */
  canvas: HTMLCanvasElement;
  /** Сугробы и комья: лежит в документе и прокручивается с ним. */
  page: HTMLElement;
}

/** Снег без React: состояние кадра живёт вне рендера. */
export class SnowScene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tracker: SurfaceTracker;
  private readonly piles: PileViews;
  private readonly balls: BallViews;
  private readonly world: SnowWorld;
  private readonly activity: ReturnType<typeof watchPageActivity>;
  private readonly watch = new FrameWatch();
  private readonly compact = window.innerWidth < COMPACT_WIDTH;
  /** Телефону хватает 30 кадров; запас в 2 мс — на дрожание меток времени. */
  private readonly frameInterval = (this.compact ? 1000 / 30 : 1000 / 60) - 2;
  private readonly teardown: Array<() => void> = [];
  private palette: SnowPalette;
  private sprites: ChipSprites;
  private flakes: Flake[] = [];
  private gusts: Gust[] = [];
  /** Что нарисовано в прошлом кадре: стирается только это, а не весь экран. */
  private painted: number[] = [];
  private lastBlow: { x: number; y: number; time: number } | null = null;
  private pointerKnown = false;
  private press: Press | null = null;
  private scoopTimer: ReturnType<typeof setTimeout> | undefined;
  private time = 0;
  private width = 0;
  private height = 0;
  private pageWidth = 0;
  private dpr = 1;
  private rafId = 0;
  private rafTime = 0;
  private stepTime = 0;
  /** Проверка частоты кадров: снежинки на полсекунды замирают. */
  private frozen = false;
  private pileTimer: ReturnType<typeof setTimeout> | undefined;
  private staticTimer: ReturnType<typeof setTimeout> | undefined;
  private staticRaf = 0;

  constructor(
    private readonly layers: SceneLayers,
    private level: SnowLevel,
    private readonly onLevel: (level: SnowLevel) => void,
  ) {
    const ctx = layers.canvas.getContext('2d');
    if (!ctx) throw new Error('2d context is unavailable');
    this.ctx = ctx;
    this.palette = isLight() ? LIGHT_PALETTE : DARK_PALETTE;
    this.sprites = createSprites(this.palette);
    const dpr = Math.min(2, getMobileDpr());
    this.world = new SnowWorld({
      heaviest: this.compact ? 2300 : 5000,
      most: this.compact ? 9 : 12,
      crumbs: this.compact ? 140 : 420,
    });
    this.piles = new PileViews(
      layers.page,
      dpr,
      this.palette,
      (event) => this.onPress(event),
      () => this.press?.touch === 'roll' || this.press?.touch === 'hold',
    );
    this.balls = new BallViews(layers.page, dpr, this.palette, (event, ball) =>
      this.onPress(event, ball),
    );
    this.piles.setGrabbable(isAnimated(level));
    this.activity = watchPageActivity((active) => (active ? this.wake() : this.sleep()));
    this.tracker = createSurfaceTracker({
      maxHeight: this.compact ? 24 : 42,
      maxSurfaces: this.compact ? 16 : 24,
      pageLayer: layers.page,
      prefilled: () => !isAnimated(this.level),
      onMeasure: () => this.onMeasure(),
    });

    const size = new ResizeObserver(([entry]) =>
      this.resize(entry.contentRect.width, entry.contentRect.height),
    );
    size.observe(layers.canvas);
    let light = isLight();
    const theme = new MutationObserver(() => {
      if (light === isLight()) return;
      light = isLight();
      this.palette = light ? LIGHT_PALETTE : DARK_PALETTE;
      this.sprites = createSprites(this.palette);
      this.piles.setPalette(this.palette, this.tracker.surfaces);
      this.balls.setPalette(this.palette, this.world.balls.all);
      this.fillFlakes();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    this.teardown.push(
      () => size.disconnect(),
      () => theme.disconnect(),
      () => this.activity.stop(),
      () => this.tracker.dispose(),
      () => this.balls.dispose(),
      () => this.piles.dispose(),
    );

    this.listen('pointermove', (event) => {
      if (event.pointerType !== 'touch') this.onMove(event.clientX, event.clientY);
    });
    // Касание — через touch-события: pointermove обрывается, как только страница поехала.
    const onTouch = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (event.touches.length !== 1) return;
      this.guideTouch(touch.clientX, touch.clientY);
      this.onMove(touch.clientX, touch.clientY);
    };
    this.listen('touchstart', (event) => {
      this.forgetPointer();
      onTouch(event);
    });
    this.listen('touchmove', onTouch);
    this.listen('touchend', () => this.forgetPointer());
    this.listen('pointerup', (event) => this.onRelease(event));
    this.listen('pointercancel', (event) => this.onRelease(event));
    this.listen('scroll', () => this.forgetPointer());
    this.listen('blur', () => {
      this.press = null;
      clearTimeout(this.scoopTimer);
      this.world.release();
      this.forgetPointer();
    });
    const root = document.documentElement;
    const onLeave = () => this.forgetPointer();
    root.addEventListener('pointerleave', onLeave, { passive: true });
    this.teardown.push(() => root.removeEventListener('pointerleave', onLeave));
    this.wake();
  }

  dispose() {
    this.sleep();
    clearTimeout(this.scoopTimer);
    for (const stop of this.teardown) stop();
    this.layers.canvas.width = 0;
    this.layers.canvas.height = 0;
  }

  private listen<K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
  ) {
    window.addEventListener(type, handler, { passive: true });
    this.teardown.push(() => window.removeEventListener(type, handler));
  }

  // ── Когда что работает ────────────────────────────────────────────────

  private wake() {
    if (!this.activity.active) return;
    this.startLoop();
    this.growSoon();
    this.checkStatic();
  }

  private sleep() {
    this.stopLoop();
    clearTimeout(this.pileTimer);
    this.pileTimer = undefined;
    clearTimeout(this.staticTimer);
    this.staticTimer = undefined;
    cancelAnimationFrame(this.staticRaf);
  }

  /** Шаг вниз запоминается на сессию: следующая страница не будет тормозить заново. */
  private degrade() {
    this.level = lowerLevel(this.level);
    this.frozen = false;
    if (!isAnimated(this.level)) {
      this.stopLoop();
      this.flakes = [];
      this.world.crumbs.all = [];
      this.world.balls.all = [];
      this.balls.sync([], null);
      clearTimeout(this.pileTimer);
      this.pileTimer = undefined;
      this.piles.setGrabbable(false);
      for (const { field } of this.tracker.surfaces) field.fill();
      this.piles.sync(this.tracker.surfaces);
      this.checkStatic();
    } else {
      this.allocate();
      this.fillFlakes();
    }
    this.onLevel(this.level);
  }

  /** Цикл кадров нужен, только пока есть чему двигаться. */
  private startLoop() {
    if (this.rafId || !this.activity.active || !isAnimated(this.level) || this.width === 0) return;
    if (this.idle()) return;
    this.allocate();
    this.layers.canvas.style.visibility = 'visible';
    this.watch.restart();
    this.rafTime = performance.now();
    this.stepTime = this.rafTime;
    this.rafId = requestAnimationFrame(this.onFrame);
  }

  private idle(): boolean {
    return this.flakes.length === 0 && !this.world.moving;
  }

  private stopLoop() {
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.clear();
    this.layers.canvas.style.visibility = 'hidden';
  }

  private readonly onFrame = (time: number) => {
    this.rafId = requestAnimationFrame(this.onFrame);
    const elapsed = time - this.rafTime;
    const verdict = this.watch.push(elapsed);
    // Комья и сугробы — на каждом кадре: на 30 кадрах движение за рукой рваное.
    this.play(Math.min(0.05, elapsed / 1000));
    this.rafTime = time;
    if (verdict === 'slow') {
      this.degrade();
      return;
    }
    if (verdict !== 'ok') this.frozen = verdict === 'probe';

    const delta = time - this.stepTime;
    if (delta < this.frameInterval) return;
    this.stepTime = time;
    if (this.frozen) return;
    this.step(Math.min(0.05, delta / 1000));
    this.draw();
    if (this.idle()) this.stopLoop();
  };

  /** Шаг снега под рукой. Нечему двигаться и рука не у снега — почти бесплатный. */
  private play(seconds: number): void {
    if (seconds <= 0 || (!this.pointerKnown && !this.world.moving)) return;
    const { page } = this.layers;
    this.world.step(seconds, this.pageWidth, page.clientHeight);
    this.piles.paint(this.tracker.surfaces);
    this.balls.sync(this.world.balls.all, this.world.balls.held);
    if (!this.world.grown) this.growSoon();
  }

  private onMeasure() {
    this.pageWidth = this.layers.page.clientWidth;
    this.world.setShelves(this.tracker.surfaces, (element) => !(element as Element).isConnected);
    this.piles.sync(this.tracker.surfaces);
    this.balls.sync(this.world.balls.all, this.world.balls.held);
    this.growSoon();
  }

  private growSoon() {
    if (this.pileTimer || !this.activity.active || !isAnimated(this.level)) return;
    if (this.world.grown) return;
    this.pileTimer = setTimeout(() => {
      this.pileTimer = undefined;
      this.world.grow(PILE_TICK_MS / 1000);
      this.piles.paint(this.tracker.surfaces);
      this.growSoon();
    }, PILE_TICK_MS);
  }

  /** Анимации уже нет, а кадры всё равно рвутся — убираем и неподвижный снег. */
  private checkStatic() {
    if (this.level !== 'static' || this.staticTimer) return;
    this.staticTimer = setTimeout(() => {
      const frames: number[] = [];
      let elapsed = 0;
      let last = performance.now();
      const sample = (time: number) => {
        const delta = time - last;
        last = time;
        if (delta > 0 && delta < 400) {
          frames.push(delta);
        }
        elapsed += delta;
        if (elapsed < STATIC_CHECK_MS) this.staticRaf = requestAnimationFrame(sample);
        else if (frames.length === 0 || isSlowWindow(frames)) this.degrade();
      };
      this.staticRaf = requestAnimationFrame(sample);
    }, STATIC_CHECK_DELAY_MS);
  }

  // ── Снежинки ──────────────────────────────────────────────────────────

  private resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    if (this.rafId) this.allocate();
    this.fillFlakes();
    this.startLoop();
  }

  private allocate() {
    const { canvas } = this.layers;
    const screenDpr = this.level === 'full' ? Math.min(2, getMobileDpr()) : 1;
    const dpr = canvasScale(this.width, this.height, screenDpr);
    const width = Math.round(this.width * dpr);
    const height = Math.round(this.height * dpr);
    if (canvas.width === width && canvas.height === height) return;
    this.dpr = dpr;
    canvas.width = width;
    canvas.height = height;
    this.painted.length = 0;
  }

  private fillFlakes() {
    // Размер ещё не известен: все снежинки легли бы в левый край.
    if (this.width === 0) return;
    const budget = flakeBudget(this.width, this.height, {
      compact: this.compact,
      weak: this.level !== 'full',
      amount: this.palette.amount,
    });
    const count = isAnimated(this.level)
      ? Math.round(this.level === 'sparse' ? budget / 2 : budget)
      : 0;
    this.flakes.length = Math.min(this.flakes.length, count);
    while (this.flakes.length < count) {
      this.flakes.push(createFlake(this.width, this.height, true));
    }
  }

  private step(seconds: number) {
    this.time += seconds;
    for (const gust of this.gusts) gust.strength *= Math.exp(-seconds / 1.05);
    this.gusts = this.gusts.filter(({ strength }) => strength > 0.03);
    this.flakes.forEach((flake, index) => {
      moveFlake(flake, seconds, this.time, this.width, this.gusts, this.palette);
      if (flake.y > this.height + 6) {
        this.flakes[index] = createFlake(this.width, this.height, false);
      }
    });
  }

  /** Осыпь и снежинки занимают доли процента экрана — стирать его целиком дорого. */
  private clear() {
    const { ctx, painted, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = 0; i < painted.length; i += 3) {
      const size = painted[i + 2];
      ctx.clearRect(painted[i] - size, painted[i + 1] - size, size * 2, size * 2);
    }
    painted.length = 0;
  }

  private draw() {
    this.clear();
    const { ctx, dpr, painted, palette, sprites, height, time } = this;
    const chip = (image: HTMLCanvasElement, x: number, y: number, r: number, angle: number) => {
      const half = r * CHIP_HALF;
      // Рисунок повёрнут: его угол выступает за квадрат в √2 раза.
      painted.push(x, y, half * 1.45 + 1);
      const cos = Math.cos(angle) * dpr;
      const sin = Math.sin(angle) * dpr;
      ctx.setTransform(cos, sin, -sin, cos, x * dpr, y * dpr);
      ctx.drawImage(image, -half, -half, half * 2, half * 2);
    };
    // Снежинки проявляются плавно: первые не выскакивают посреди экрана.
    const appear = Math.min(1, time / 1.5);
    for (const flake of this.flakes) {
      // Книзу снег редеет: над содержимым экрана он не мельтешит.
      const fade = Math.min(1, 0.35 + (height - flake.y) / (height * 0.5), (flake.y + 6) / 30);
      if (fade <= 0) continue;
      ctx.globalAlpha = (palette.far + flake.near * (palette.close - palette.far)) * fade * appear;
      const angle = time * (flake.phase - 3.5) * 0.2;
      chip(sprites.flakes[flake.sprite], flake.x, flake.y, flakeSize(flake, palette), angle);
    }

    const origin = this.tracker.pageTop();
    for (const crumb of this.world.crumbs.all) {
      const y = crumb.y + origin;
      if (y < -20 || y > height + 20) continue;
      ctx.globalAlpha = Math.min(1, crumb.life * 4);
      if (!crumb.bit) {
        chip(sprites.crumbs[crumb.sprite], crumb.x, y, crumb.size, crumb.angle);
        continue;
      }
      painted.push(crumb.x, y, crumb.size + 4);
      ctx.setTransform(dpr, 0, 0, dpr, crumb.x * dpr, y * dpr);
      ctx.rotate(crumb.angle);
      ctx.fillStyle = { carrot: CARROT, coal: COAL, twig: palette.twig }[crumb.bit];
      ctx.beginPath();
      if (crumb.bit === 'coal') ctx.arc(0, 0, crumb.size, 0, 7);
      else if (crumb.bit === 'twig') ctx.rect(-crumb.size / 2, -0.8, crumb.size, 1.6);
      else {
        ctx.moveTo(-crumb.size / 2, -crumb.size * 0.15);
        ctx.lineTo(crumb.size / 2, 0);
        ctx.lineTo(-crumb.size / 2, crumb.size * 0.15);
      }
      ctx.fill();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
  }

  // ── Рука ──────────────────────────────────────────────────────────────

  private toPage(x: number, y: number): Point {
    const origin = this.layers.page.getBoundingClientRect();
    return { x: x - origin.left, y: y - origin.top };
  }

  /** Где рука на снегу: палец закрывает снег собой, поэтому ком держится над ним. */
  private aim(x: number, y: number): Point {
    const at = this.toPage(x, y);
    const { press } = this;
    if (press?.touch === 'hold') return { x: at.x, y: heldAt(at.y, press.line) };
    if (press?.touch === 'roll' && press.line !== null) return { x: at.x, y: press.line };
    return at;
  }

  private guideTouch(x: number, y: number): void {
    const { press } = this;
    if (!press?.touch) return;
    const mode = nextTouchMode(press.touch, press, { x, y });
    if (mode === press.touch) return;
    clearTimeout(this.scoopTimer);
    if (mode === 'hold') this.pickUp(press, x, y);
    else press.touch = mode;
  }

  /** Взять в руку то, что под пальцем: скатанный ком, вал или горсть снега. */
  private pickUp(press: Press, x: number, y: number): void {
    const at = this.toPage(x, y);
    const from = press.line === null ? at : { x: at.x, y: press.line };
    if (!this.world.grab(from)) return;
    press.touch = 'hold';
    press.holding = true;
    this.pointerKnown = true;
    this.world.point(this.aim(x, y));
    this.startLoop();
  }

  private onMove(x: number, y: number) {
    if (!isAnimated(this.level) || !this.activity.active) return;
    const at = { x, y, time: performance.now() };
    const last = this.lastBlow;
    if (!last || at.time - last.time > 250) this.lastBlow = at;
    else if (blow(this.gusts, last, at, this.compact ? 30 : 90)) this.lastBlow = at;
    this.world.point(this.aim(x, y), !this.pointerKnown);
    this.pointerKnown = true;
    this.startLoop();
  }

  /** Указатель ушёл или страница поехала под ним: следующее движение — с чистого места. */
  private forgetPointer() {
    if (this.world.balls.busy) return;
    this.pointerKnown = false;
    this.lastBlow = null;
    this.world.leave();
  }

  private onPress(event: PointerEvent, ball?: Ball) {
    if (this.press || event.button !== 0 || !isAnimated(this.level)) return;
    // Без этого браузер начал бы выделять текст под снегом.
    event.preventDefault();
    const at = this.toPage(event.clientX, event.clientY);
    const finger = event.pointerType === 'touch';
    // Палец по сугробу катает снег, как мышь; задержался — зачерпнул горсть.
    const waits = finger && ball === undefined;
    const holding = !waits && this.world.grab(at, this.world.balls.near(at, 0) ?? ball);
    if (holding) (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    this.pointerKnown ||= holding;
    this.press = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
      holding,
      touch: waits ? 'wait' : finger ? 'hold' : null,
      line: waits ? this.world.snowLine(at) : null,
    };
    if (waits) {
      const { press } = this;
      clearTimeout(this.scoopTimer);
      this.scoopTimer = setTimeout(() => {
        if (this.press === press && press.touch === 'wait') this.pickUp(press, press.x, press.y);
      }, SCOOP_AFTER_MS);
    }
    this.startLoop();
  }

  private onRelease(event: PointerEvent) {
    const { press } = this;
    if (!press || press.id !== event.pointerId) return;
    this.press = null;
    clearTimeout(this.scoopTimer);
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    const tapped = moved < TAP_MOVE && performance.now() - press.time < TAP_MS;
    if (press.holding) this.world.release(tapped);
    if (tapped && event.type === 'pointerup') {
      passClick(this.layers.page, event.clientX, event.clientY);
    }
  }
}
