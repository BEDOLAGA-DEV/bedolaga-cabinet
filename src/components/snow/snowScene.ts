import { getMobileDpr } from '@/hooks/useAnimationLoop';
import { canvasScale, lowerLevel, type SnowLevel } from './deviceLevel';
import { FrameWatch, isSlowWindow } from './frameWatch';
import { watchPageActivity } from './pageActivity';
import { PileViews } from './pileViews';
import {
  type Crumb,
  createCrumb,
  createFlake,
  type Flake,
  flakeBudget,
  moveCrumb,
  moveFlake,
} from './snowFlakes';
import { createSprites, DARK_PALETTE, type FlakeSprites, LIGHT_PALETTE } from './snowPaint';
import {
  brushPile,
  brushPoints,
  cornerDrop,
  fillPile,
  growPile,
  heightAt,
  landFlake,
} from './snowPile';
import { createSurfaceTracker, type Surface, type SurfaceTracker } from './surfaceTracker';

const COMPACT_WIDTH = 768;
/** Сугробы меняются медленно: десяти пересчётов в секунду достаточно. */
const PILE_TICK_MS = 100;
/** Доля снежинок, которая ложится на край; остальные пролетают дальше. */
const LANDING_SHARE = 0.5;
/** Видимость снежинок над карточкой: глубина остаётся, чтение не страдает. */
const OVER_CARD = 0.4;
const MAX_CRUMBS = 110;
/** Неподвижный снег проверяется один раз: спустя паузу, по стольким миллисекундам кадров. */
const STATIC_CHECK_DELAY_MS = 3000;
const STATIC_CHECK_MS = 2500;

const isLight = () => document.documentElement.classList.contains('light');
const isAnimated = (level: SnowLevel) => level !== 'static' && level !== 'off';

export interface SceneLayers {
  /** Снежинки и осыпь, закреплён на экране. */
  canvas: HTMLCanvasElement;
  /** Сугробы карточек: лежит в документе и прокручивается с ним. */
  page: HTMLElement;
}

/** Снег без React: состояние кадра живёт вне рендера. */
export class SnowScene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tracker: SurfaceTracker;
  private readonly piles: PileViews;
  private readonly activity: ReturnType<typeof watchPageActivity>;
  private readonly watch = new FrameWatch();
  private readonly compact = window.innerWidth < COMPACT_WIDTH;
  private readonly maxHeight = this.compact ? 8 : 10;
  /** Телефону хватает 30 кадров; запас в 2 мс — на дрожание меток времени. */
  private readonly frameInterval = (this.compact ? 1000 / 30 : 1000 / 60) - 2;
  private readonly teardown: Array<() => void> = [];
  private sprites: FlakeSprites;
  private flakes: Flake[] = [];
  private crumbs: Crumb[] = [];
  /** Что нарисовано в прошлом кадре: стирается только это, а не весь экран. */
  private painted: number[] = [];
  private pointer: { x: number; y: number; time: number } | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private frame = 0;
  private rafId = 0;
  private rafTime = 0;
  private stepTime = 0;
  /** Проверка частоты кадров: снежинки на полсекунды замирают. */
  private frozen = false;
  private pileTimer: ReturnType<typeof setTimeout> | undefined;
  private staticTimer: ReturnType<typeof setTimeout> | undefined;
  private staticRaf = 0;
  private syncRaf = 0;

  constructor(
    private readonly layers: SceneLayers,
    private falling: boolean,
    private level: SnowLevel,
    private readonly onLevel: (level: SnowLevel) => void,
  ) {
    const ctx = layers.canvas.getContext('2d');
    if (!ctx) throw new Error('2d context is unavailable');
    this.ctx = ctx;
    const palette = isLight() ? LIGHT_PALETTE : DARK_PALETTE;
    this.sprites = createSprites(palette);
    this.piles = new PileViews(layers.page, this.maxHeight, Math.min(2, getMobileDpr()), palette);
    this.activity = watchPageActivity((active) => (active ? this.wake() : this.sleep()));
    this.tracker = createSurfaceTracker({
      maxHeight: this.maxHeight,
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
      const next = light ? LIGHT_PALETTE : DARK_PALETTE;
      this.sprites = createSprites(next);
      this.piles.setPalette(next, this.tracker.surfaces);
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    this.teardown.push(
      () => size.disconnect(),
      () => theme.disconnect(),
      () => this.activity.stop(),
      () => this.tracker.dispose(),
      () => this.piles.dispose(),
    );

    this.listen('pointermove', (event) => {
      if (event.pointerType !== 'touch') this.brush(event.clientX, event.clientY);
    });
    // Касание — через touch-события: pointermove обрывается, как только страница поехала.
    const onTouch = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (touch) this.brush(touch.clientX, touch.clientY);
    };
    this.listen('touchstart', (event) => {
      this.pointer = null;
      onTouch(event);
    });
    this.listen('touchmove', onTouch);
    this.wake();
  }

  setFalling(falling: boolean) {
    this.falling = falling;
    this.fillFlakes();
    this.wake();
  }

  dispose() {
    this.sleep();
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
    cancelAnimationFrame(this.syncRaf);
    this.syncRaf = 0;
  }

  /** Шаг вниз запоминается на сессию: следующая страница не будет тормозить заново. */
  private degrade() {
    this.level = lowerLevel(this.level);
    this.frozen = false;
    if (!isAnimated(this.level)) {
      this.stopLoop();
      this.flakes = [];
      this.crumbs = [];
      clearTimeout(this.pileTimer);
      this.pileTimer = undefined;
      for (const { pile } of this.tracker.surfaces) fillPile(pile);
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
    if (this.flakes.length === 0 && this.crumbs.length === 0) return;
    this.allocate();
    this.layers.canvas.style.visibility = 'visible';
    this.watch.restart();
    this.rafTime = performance.now();
    this.stepTime = this.rafTime;
    this.rafId = requestAnimationFrame(this.onFrame);
  }

  private stopLoop() {
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.clear();
    this.layers.canvas.style.visibility = 'hidden';
  }

  private readonly onFrame = (time: number) => {
    this.rafId = requestAnimationFrame(this.onFrame);
    const verdict = this.watch.push(time - this.rafTime);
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
    if (this.flakes.length === 0 && this.crumbs.length === 0) this.stopLoop();
  };

  private onMeasure() {
    this.piles.sync(this.tracker.surfaces);
    this.growSoon();
  }

  private growSoon() {
    if (this.pileTimer || !this.activity.active || !isAnimated(this.level)) return;
    if (this.tracker.surfaces.every(({ pile }) => pile.settled)) return;
    this.pileTimer = setTimeout(() => {
      this.pileTimer = undefined;
      for (const { pile } of this.tracker.surfaces) growPile(pile, PILE_TICK_MS / 1000);
      this.piles.sync(this.tracker.surfaces);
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
    });
    const count =
      this.falling && isAnimated(this.level)
        ? Math.round(this.level === 'sparse' ? budget / 2 : budget)
        : 0;
    this.flakes.length = Math.min(this.flakes.length, count);
    while (this.flakes.length < count) {
      this.flakes.push(createFlake(this.width, this.height, true));
    }
  }

  private step(seconds: number) {
    this.frame++;
    const pageTop = this.tracker.pageTop();
    this.flakes.forEach((flake, index) => {
      const before = flake.y;
      moveFlake(flake, seconds, this.width);
      if (flake.y > this.height + 8 || this.settle(flake, before, pageTop)) {
        this.flakes[index] = createFlake(this.width, this.height, false);
        return;
      }
      // Что под снежинкой, проверяем через кадр: сама она за это время едва сдвинется.
      if ((index + this.frame) % 2 !== 0) return;
      flake.visibility += (this.visibilityAt(flake, pageTop) - flake.visibility) * 0.4;
    });
    this.crumbs = this.crumbs.filter((crumb) => moveCrumb(crumb, seconds));
    // Осыпь падает поперёк карточки — над текстом и полями она тоже гаснет.
    for (const crumb of this.crumbs) {
      if (this.visibilityAt(crumb, pageTop) === 0) crumb.life = Math.min(crumb.life, 0.12);
    }
  }

  /** Снежинка пересекла верх сугроба: легла (true) или пролетела дальше. */
  private settle(flake: Flake, before: number, pageTop: number): boolean {
    for (const surface of this.tracker.surfaces) {
      if (surface.scale === 0 || flake.x < surface.left || flake.x > surface.right) continue;
      const x = flake.x - surface.left;
      const line =
        surface.top +
        pageTop +
        cornerDrop(x, surface.pile.width, surface.radius) -
        heightAt(surface.pile, x) * surface.scale;
      if (before >= line || flake.y < line) continue;
      if (Math.random() > LANDING_SHARE) return false;
      landFlake(surface.pile, x, flake.size);
      return true;
    }
    return false;
  }

  private visibilityAt({ x, y }: { x: number; y: number }, pageTop: number): number {
    const pageY = y - pageTop;
    for (const zone of this.tracker.zones) {
      if (
        x > zone.left - 4 &&
        x < zone.right + 4 &&
        pageY > zone.top - 14 &&
        pageY < zone.bottom + 4
      )
        return 0;
    }
    for (const surface of this.tracker.surfaces) {
      if (x > surface.left && x < surface.right && pageY > surface.top && pageY < surface.bottom)
        return OVER_CARD;
    }
    return 1;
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
    const { ctx, dpr, painted } = this;
    for (const flake of this.flakes) {
      const alpha = flake.alpha * flake.visibility;
      if (alpha < 0.02) continue;
      ctx.globalAlpha = alpha;
      const size = flake.size * (flake.crystal ? 1.35 : 1.5);
      // Кристалл повёрнут: его угол выступает за квадрат в √2 раза.
      painted.push(flake.x, flake.y, size * 1.5 + 1);
      if (!flake.crystal) {
        ctx.drawImage(this.sprites.dot, flake.x - size, flake.y - size, size * 2, size * 2);
        continue;
      }
      const cos = Math.cos(flake.angle) * dpr;
      const sin = Math.sin(flake.angle) * dpr;
      ctx.setTransform(cos, sin, -sin, cos, flake.x * dpr, flake.y * dpr);
      ctx.drawImage(this.sprites.crystal, -size, -size, size * 2, size * 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    for (const crumb of this.crumbs) {
      ctx.globalAlpha = Math.min(1, crumb.life * 2.4) * 0.85;
      const size = crumb.size * 1.5;
      painted.push(crumb.x, crumb.y, size + 1);
      ctx.drawImage(this.sprites.dot, crumb.x - size, crumb.y - size, size * 2, size * 2);
    }
    ctx.globalAlpha = 1;
  }

  // ── Смахивание ────────────────────────────────────────────────────────

  private brush(x: number, y: number) {
    if (!isAnimated(this.level)) return;
    const now = performance.now();
    const last = this.pointer;
    const to = { x, y, time: now };
    this.pointer = to;
    const from = last && now - last.time < 160 ? last : to;
    const push = Math.max(-140, Math.min(140, (x - from.x) * 5));
    const pageTop = this.tracker.pageTop();
    let touched = false;
    for (const surface of this.tracker.surfaces) {
      if (surface.scale === 0) continue;
      touched = this.brushSurface(surface, surface.top + pageTop, from, to, push) || touched;
    }
    if (!touched) return;
    this.startLoop();
    this.growSoon();
    // Событий мыши бывает больше, чем кадров, — рисуем не чаще кадра.
    this.syncRaf ||= requestAnimationFrame(() => {
      this.syncRaf = 0;
      this.piles.sync(this.tracker.surfaces);
    });
  }

  private brushSurface(
    surface: Surface,
    top: number,
    from: { x: number; y: number },
    to: { x: number; y: number },
    push: number,
  ): boolean {
    const reach = this.compact ? 20 : 17;
    const box = { left: surface.left, right: surface.right, top, bottom: top };
    const points = brushPoints(box, this.maxHeight * surface.scale, from, to, reach);
    let touched = false;
    for (const point of points) {
      for (const lump of brushPile(surface.pile, point, reach)) {
        touched = true;
        if (this.crumbs.length >= MAX_CRUMBS || Math.random() > lump.amount * 0.3) continue;
        const drop = cornerDrop(lump.x, surface.pile.width, surface.radius);
        const height = lump.height * surface.scale * Math.random();
        this.crumbs.push(createCrumb(surface.left + lump.x, top + drop - height, push));
      }
    }
    return touched;
  }
}
