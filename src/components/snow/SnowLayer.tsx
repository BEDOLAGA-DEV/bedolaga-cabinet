import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { getMobileDpr, useAnimationLoop } from '@/hooks/useAnimationLoop';
import {
  type Crumb,
  createCrumb,
  createFlake,
  type Flake,
  flakeBudget,
  moveCrumb,
  moveFlake,
} from './snowFlakes';
import {
  createSprites,
  DARK_PALETTE,
  type FlakeSprites,
  LIGHT_PALETTE,
  type PileShape,
  shapePile,
  type SnowPalette,
} from './snowPaint';
import {
  brushPile,
  brushPoints,
  cornerDrop,
  growPile,
  heightAt,
  landFlake,
  type SnowPile,
} from './snowPile';
import { createSurfaceTracker, type Surface, type SurfaceTracker } from './surfaceTracker';

export interface SnowLayerProps {
  /** false — фон сам рисует снегопад, слой оставляет только сугробы. */
  falling: boolean;
}

const COMPACT_WIDTH = 768;
/** Сугробы меняются медленно: десяти пересчётов в секунду достаточно. */
const PILE_TICK_SECONDS = 0.1;
/** Доля снежинок, которая ложится на край; остальные пролетают дальше. */
const LANDING_SHARE = 0.5;
/** Видимость снежинок над карточкой: глубина остаётся, чтение не страдает. */
const OVER_CARD = 0.4;
const MAX_CRUMBS = 110;

function isWeakDevice(): boolean {
  const { hardwareConcurrency, deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  return (hardwareConcurrency ?? 8) <= 4 || (deviceMemory ?? 8) <= 4;
}

const isLight = () => document.documentElement.classList.contains('light');

interface Pointer {
  x: number;
  y: number;
  time: number;
}

/** Снег без React: состояние кадра живёт вне рендера. */
class SnowScene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tracker: SurfaceTracker;
  private readonly compact = window.innerWidth < COMPACT_WIDTH;
  private readonly weak = isWeakDevice();
  private readonly maxHeight = this.compact ? 8 : 10;
  private readonly shapes = new WeakMap<SnowPile, PileShape>();
  private readonly teardown: Array<() => void> = [];
  private palette: SnowPalette = DARK_PALETTE;
  private sprites: FlakeSprites;
  private gradient: CanvasGradient;
  private flakes: Flake[] = [];
  private crumbs: Crumb[] = [];
  private pointer: Pointer | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private quality = 1;
  private slowFrames = 0;
  private pileClock = 0;
  private frame = 0;
  private scrollY = window.scrollY;
  private scrollSpeed = 0;
  /** Кадр уже нарисован обработчиком прокрутки. */
  private drawn = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    private falling: boolean,
  ) {
    this.ctx = ctx;
    this.sprites = createSprites(this.palette);
    this.gradient = this.createGradient();
    this.applyTheme();
    this.tracker = createSurfaceTracker({
      maxHeight: this.maxHeight,
      maxSurfaces: this.compact ? 10 : 16,
    });

    const size = new ResizeObserver(([entry]) =>
      this.resize(entry.contentRect.width, entry.contentRect.height),
    );
    size.observe(canvas);
    const theme = new MutationObserver(() => this.applyTheme());
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    this.teardown.push(
      () => size.disconnect(),
      () => theme.disconnect(),
      () => this.tracker.dispose(),
    );

    this.listen('scroll', () => this.onScroll());
    // Прокрутка внутреннего блока (настройки админки) до window не всплывает.
    const onInnerScroll = (event: Event) => {
      if (event.target !== document) this.tracker.touch();
    };
    document.addEventListener('scroll', onInnerScroll, { passive: true, capture: true });
    this.teardown.push(() =>
      document.removeEventListener('scroll', onInnerScroll, { capture: true }),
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
  }

  private listen<K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
  ) {
    window.addEventListener(type, handler, { passive: true });
    this.teardown.push(() => window.removeEventListener(type, handler));
  }

  setFalling(falling: boolean) {
    this.falling = falling;
    this.fillFlakes();
  }

  dispose() {
    for (const stop of this.teardown) stop();
  }

  private createGradient(): CanvasGradient {
    const gradient = this.ctx.createLinearGradient(0, -this.maxHeight, 0, 3);
    gradient.addColorStop(0, this.palette.top);
    gradient.addColorStop(0.35, this.palette.top);
    gradient.addColorStop(1, this.palette.bottom);
    return gradient;
  }

  private applyTheme() {
    const palette = isLight() ? LIGHT_PALETTE : DARK_PALETTE;
    if (palette === this.palette) return;
    this.palette = palette;
    this.sprites = createSprites(palette);
    this.gradient = this.createGradient();
  }

  private resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.dpr = Math.min(2, getMobileDpr());
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.fillFlakes();
    this.draw();
  }

  private fillFlakes() {
    // Размер ещё не известен: все снежинки легли бы в левый край.
    if (this.width === 0) return;
    const count = this.falling
      ? Math.round(
          flakeBudget(this.width, this.height, { compact: this.compact, weak: this.weak }) *
            this.quality,
        )
      : 0;
    this.flakes.length = Math.min(this.flakes.length, count);
    while (this.flakes.length < count) {
      this.flakes.push(createFlake(this.width, this.height, true));
    }
  }

  private topOf(surface: Surface): number {
    return surface.fixed ? surface.top : surface.top - this.scrollY;
  }

  private onScroll() {
    // Шторка закрепила страницу: старые координаты уже неверны, рисовать по ним нельзя.
    this.tracker.flush();
    const { scrollY } = window;
    this.scrollSpeed = Math.max(this.scrollSpeed, Math.abs(scrollY - this.scrollY));
    this.scrollY = scrollY;
    // Рисуем в самом событии, а не в следующем кадре цикла (на телефоне он идёт
    // через раз): иначе сугробы отставали бы от карточек.
    this.draw();
    this.drawn = true;
  }

  private brush(x: number, y: number) {
    const now = performance.now();
    const last = this.pointer;
    this.pointer = { x, y, time: now };
    const from = last && now - last.time < 160 ? last : this.pointer;
    const push = Math.max(-140, Math.min(140, (x - from.x) * 5));
    const reach = this.compact ? 20 : 17;

    for (const surface of this.tracker.surfaces) {
      if (surface.scale === 0 || surface.opacity < 0.5) continue;
      const top = this.topOf(surface);
      const box = { left: surface.left, right: surface.right, top, bottom: top };
      const points = brushPoints(box, this.maxHeight * surface.scale, from, this.pointer, reach);
      for (const point of points) {
        for (const lump of brushPile(surface.pile, point, reach)) {
          if (this.crumbs.length >= MAX_CRUMBS) break;
          if (Math.random() > lump.amount * 0.3) continue;
          const drop = cornerDrop(lump.x, surface.pile.width, surface.radius);
          this.crumbs.push(
            createCrumb(
              surface.left + lump.x,
              top + drop - lump.height * surface.scale * Math.random(),
              push,
            ),
          );
        }
      }
    }
  }

  tick(now: number, delta: number) {
    const seconds = Math.min(0.05, delta / 1000);
    this.watchSpeed(delta);
    this.frame++;
    this.scrollY = window.scrollY;
    this.tracker.update(now);

    this.pileClock += seconds;
    if (this.pileClock >= PILE_TICK_SECONDS) {
      for (const { pile } of this.tracker.surfaces) growPile(pile, this.pileClock);
      this.pileClock = 0;
    }

    this.flakes.forEach((flake, index) => {
      const before = flake.y;
      moveFlake(flake, seconds, this.width);
      if (flake.y > this.height + 8 || this.settle(flake, before)) {
        this.flakes[index] = createFlake(this.width, this.height, false);
        return;
      }
      // Что под снежинкой, проверяем через раз: за четыре кадра она едва сдвинется.
      const target = (index + this.frame) % 4 === 0 ? this.visibilityAt(flake) : null;
      if (target !== null) flake.visibility += (target - flake.visibility) * 0.45;
    });
    this.crumbs = this.crumbs.filter((crumb) => moveCrumb(crumb, seconds));
    // Осыпь падает поперёк карточки — над текстом и полями она тоже гаснет.
    for (const crumb of this.crumbs) {
      if (this.visibilityAt(crumb) === 0) crumb.life = Math.min(crumb.life, 0.12);
    }

    if (!this.drawn) this.draw();
    this.drawn = false;
    this.scrollSpeed *= 0.8;
  }

  /** Не успевает устройство — снежинок становится меньше, а не кадров. */
  private watchSpeed(delta: number) {
    const slow = delta > (this.compact ? 50 : 28) && delta < 500;
    this.slowFrames = Math.max(0, this.slowFrames + (slow ? 1 : -0.5));
    if (this.slowFrames > 45 && this.quality > 0.35) {
      this.quality *= 0.7;
      this.slowFrames = 0;
      this.fillFlakes();
    }
  }

  /** Снежинка пересекла верх сугроба: легла (true) или пролетела дальше. */
  private settle(flake: Flake, before: number): boolean {
    for (const surface of this.tracker.surfaces) {
      if (surface.scale === 0 || flake.x < surface.left || flake.x > surface.right) continue;
      const x = flake.x - surface.left;
      const line =
        this.topOf(surface) +
        cornerDrop(x, surface.pile.width, surface.radius) -
        heightAt(surface.pile, x) * surface.scale;
      if (before >= line || flake.y < line) continue;
      if (Math.random() > LANDING_SHARE) return false;
      landFlake(surface.pile, x, flake.size);
      return true;
    }
    return false;
  }

  private visibilityAt({ x, y }: { x: number; y: number }): number {
    const pageY = y + this.scrollY;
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
      const at = surface.fixed ? y : pageY;
      if (x > surface.left && x < surface.right && at > surface.top && at < surface.bottom)
        return this.tracker.crowded ? 0 : OVER_CARD;
    }
    return 1;
  }

  private draw() {
    const { ctx, dpr, width, height } = this;
    if (width === 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    for (const flake of this.flakes) {
      const alpha = flake.alpha * flake.visibility;
      if (alpha < 0.02) continue;
      ctx.globalAlpha = alpha;
      if (!flake.crystal) {
        const size = flake.size * 1.5;
        ctx.drawImage(this.sprites.dot, flake.x - size, flake.y - size, size * 2, size * 2);
        continue;
      }
      const cos = Math.cos(flake.angle) * dpr;
      const sin = Math.sin(flake.angle) * dpr;
      const size = flake.size * 1.35;
      ctx.setTransform(cos, sin, -sin, cos, flake.x * dpr, flake.y * dpr);
      ctx.drawImage(this.sprites.crystal, -size, -size, size * 2, size * 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // При резком пролистывании слой отстаёт от страницы на кадр: лучше
    // приглушить снег, чем показать его посреди чужого текста.
    const steady = Math.min(1, Math.max(0, 1 - (this.scrollSpeed - 36) / 60));
    ctx.fillStyle = this.gradient;
    for (const surface of this.tracker.surfaces) this.drawPile(surface, steady);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const crumb of this.crumbs) {
      ctx.globalAlpha = Math.min(1, crumb.life * 2.4) * 0.85;
      const size = crumb.size * 1.5;
      ctx.drawImage(this.sprites.dot, crumb.x - size, crumb.y - size, size * 2, size * 2);
    }
    ctx.globalAlpha = 1;
  }

  private drawPile(surface: Surface, steady: number) {
    const { ctx, dpr } = this;
    const alpha = surface.opacity * (surface.fixed ? 1 : steady);
    const top = this.topOf(surface);
    if (surface.scale === 0 || alpha < 0.02 || top < -30 || top > this.height + 20) return;

    const { pile } = surface;
    let shape = this.shapes.get(pile);
    if (!shape || pile.dirty || shape.scale !== surface.scale) {
      shape = shapePile(pile, surface.scale);
      this.shapes.set(pile, shape);
      pile.dirty = false;
    }
    ctx.setTransform(dpr, 0, 0, dpr, surface.left * dpr, top * dpr);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = this.palette.edge;
    for (const edge of shape.edges) ctx.fill(edge);
    ctx.fillStyle = this.gradient;
    ctx.fill(shape.snow);
  }
}

export default function SnowLayer({ falling }: SnowLayerProps): ReactNode {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<SnowScene | null>(null);
  const fallingRef = useRef(falling);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const scene = new SnowScene(canvas, ctx, fallingRef.current);
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    fallingRef.current = falling;
    sceneRef.current?.setFalling(falling);
  }, [falling]);

  useAnimationLoop((time, delta) => sceneRef.current?.tick(time, delta), []);

  // z-index 1 — над содержимым страницы, но ниже всего, что открывается поверх
  // неё: выпадающие списки кабинета начинаются с 10, шапка, нижняя панель и
  // окна — с 40. Панель перекрывает основание своего сугроба, снег лежит за её краем.
  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-snow-layer=""
      className="pointer-events-none fixed inset-0 h-full w-full select-none"
      style={{ zIndex: 1, contain: 'strict' }}
    />,
    document.body,
  );
}
