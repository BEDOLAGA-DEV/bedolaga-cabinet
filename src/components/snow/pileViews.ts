import { drawPile, type SnowPalette } from './snowPaint';
import { markDrawn, type SnowPile } from './snowPile';
import type { Surface } from './surfaceTracker';

interface PileView {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Полоска, за которую снег берут рукой. */
  hit: HTMLDivElement;
  pile: SnowPile;
  /** С чем нарисовано: другая ширина, запас по высоте или тема — рисовать заново. */
  look: string;
  place: string;
}

/** Мягкая кромка выступает над сугробом на пару пикселей. */
const TOP_ROOM = 3;
const BOTTOM_ROOM = 4;
const MAX_SPARE = 6;

/**
 * Холсты сугробов: узкая полоска на карточку, лежащая в самом документе.
 * Прокручивает их браузер вместе со страницей — ни одного кадра из JS.
 */
export class PileViews {
  private readonly views = new Map<SnowPile, PileView>();
  private readonly spare: PileView[] = [];
  private palette: SnowPalette;
  private grabbable = true;
  private readonly coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;

  constructor(
    private readonly pageLayer: HTMLElement,
    private readonly maxHeight: number,
    private readonly dpr: number,
    palette: SnowPalette,
    private readonly onPress: (event: PointerEvent) => void,
  ) {
    this.palette = palette;
  }

  /** На слабом устройстве снег только лежит: полоски не должны перехватывать касания. */
  setGrabbable(on: boolean): void {
    this.grabbable = on;
    for (const { hit } of this.views.values()) hit.style.pointerEvents = on ? 'auto' : 'none';
  }

  setPalette(palette: SnowPalette, surfaces: readonly Surface[]): void {
    this.palette = palette;
    for (const view of this.views.values()) view.look = '';
    this.sync(surfaces);
  }

  /** Расставляет холсты по карточкам и рисует те, чья форма изменилась. */
  sync(surfaces: readonly Surface[]): void {
    const shown = surfaces.filter((surface) => surface.scale > 0);
    const piles = new Set(shown.map((surface) => surface.pile));
    for (const [pile, view] of this.views) if (!piles.has(pile)) this.release(pile, view);
    for (const surface of shown) {
      const view = this.views.get(surface.pile) ?? this.acquire(surface);
      if (!view) continue;
      this.place(view, surface);
      this.paint(view, surface);
    }
  }

  dispose(): void {
    for (const [pile, view] of this.views) this.release(pile, view);
    for (const { canvas, hit } of this.spare) {
      canvas.remove();
      hit.remove();
    }
    this.spare.length = 0;
  }

  private acquire(surface: Surface): PileView | null {
    let view = this.spare.pop();
    if (!view) {
      const canvas = document.createElement('canvas');
      // willReadFrequently — холст без видеокарты: Chrome рисует его вместе со
      // страницей, а не отдельным слоем, и на слабых Android кадров теряется меньше.
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      canvas.style.position = 'absolute';
      canvas.style.left = '0';
      canvas.style.top = '0';
      const hit = document.createElement('div');
      hit.dataset.snowGrab = '';
      Object.assign(hit.style, {
        position: 'absolute',
        left: '0',
        top: '0',
        cursor: 'grab',
        // Вверх-вниз палец листает страницу, вбок — катает снег.
        touchAction: 'pan-y',
      });
      hit.addEventListener('pointerdown', this.onPress);
      view = { canvas, ctx, hit, pile: surface.pile, look: '', place: '' };
    }
    view.pile = surface.pile;
    view.look = '';
    view.place = '';
    if (!view.canvas.parentNode) this.pageLayer.append(view.canvas, view.hit);
    view.canvas.style.display = 'block';
    view.hit.style.display = 'block';
    view.hit.style.pointerEvents = this.grabbable ? 'auto' : 'none';
    this.views.set(surface.pile, view);
    return view;
  }

  private release(pile: SnowPile, view: PileView): void {
    this.views.delete(pile);
    if (this.spare.length < MAX_SPARE) {
      view.canvas.style.display = 'none';
      view.hit.style.display = 'none';
      this.spare.push(view);
      return;
    }
    // Safari освобождает память холста, только когда он пуст.
    view.canvas.width = 0;
    view.canvas.height = 0;
    view.canvas.remove();
    view.hit.remove();
  }

  private place(view: PileView, surface: Surface): void {
    // Целые CSS-пиксели: дробный сдвиг слоя браузер при прокрутке округляет то в
    // одну сторону, то в другую, и снег подрагивал бы относительно карточки.
    const x = Math.round(surface.left);
    const y = Math.round(surface.top) - this.maxHeight - TOP_ROOM;
    const place = `translate(${x}px, ${y}px)`;
    const reach = Math.max(4, Math.ceil(this.maxHeight * surface.scale));
    const look = `${place}|${reach}|${Math.round(surface.pile.width)}`;
    if (look === view.place) return;
    view.place = look;
    view.canvas.style.transform = place;
    // Полоска чуть заходит на карточку: под палец. Простое нажатие проходит сквозь неё.
    const inside = this.coarse ? 10 : 2;
    view.hit.style.transform = `translate(${x}px, ${Math.round(surface.top) - reach}px)`;
    view.hit.style.width = `${Math.round(surface.pile.width)}px`;
    view.hit.style.height = `${reach + inside}px`;
  }

  /** Насколько полоска заходит вниз: на скруглении угла снег лежит ниже края. */
  private depth(surface: Surface): number {
    return Math.ceil(surface.radius) + BOTTOM_ROOM;
  }

  private paint(view: PileView, surface: Surface): void {
    const { pile } = surface;
    const look = `${pile.width}|${surface.radius}|${surface.scale.toFixed(2)}`;
    if (!pile.dirty && look === view.look) return;
    view.look = look;

    const { canvas, ctx } = view;
    const above = this.maxHeight + TOP_ROOM;
    const cssWidth = Math.ceil(pile.width);
    const cssHeight = above + this.depth(surface);
    const width = Math.round(cssWidth * this.dpr);
    const height = Math.round(cssHeight * this.dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, above * this.dpr);
    drawPile(ctx, pile, surface.scale, this.maxHeight, this.palette);
    markDrawn(pile);
  }
}
