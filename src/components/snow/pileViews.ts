import { drawField, LIP, OVERHANG, type SnowPalette } from './snowPaint';
import type { SnowField } from './snowField';
import { keepFromBrowser } from './snowTouch';
import type { Surface } from './surfaceTracker';

interface PileView {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Полоска, за которую снег берут рукой. */
  hit: HTMLDivElement;
  above: number;
  place: string;
  band: string;
}

/** Тонкий слой пальцем не поймать: полоска под палец не ниже этой. */
const TOUCH_BAND = 44;
const TOP_ROOM = 4;
const MAX_SPARE = 6;
/** Тень зависит от соседних столбцов: рисуем с запасом. */
const MARGIN = 24;

/**
 * Холсты сугробов: полоска на карточку, лежащая в самом документе.
 * Прокручивает их браузер вместе со страницей — ни одного кадра из JS.
 */
export class PileViews {
  private readonly views = new Map<SnowField, PileView>();
  private readonly spare: PileView[] = [];
  private grabbable = true;
  private readonly coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;

  constructor(
    private readonly pageLayer: HTMLElement,
    private readonly dpr: number,
    private palette: SnowPalette,
    private readonly onPress: (event: PointerEvent) => void,
    /** Палец занят снегом: страница под ним не едет. */
    private readonly isBusy: () => boolean,
  ) {}

  /** На слабом устройстве снег только лежит: полоски не должны перехватывать касания. */
  setGrabbable(on: boolean): void {
    this.grabbable = on;
    for (const { hit } of this.views.values()) hit.style.pointerEvents = on ? 'auto' : 'none';
  }

  setPalette(palette: SnowPalette, surfaces: readonly Surface[]): void {
    this.palette = palette;
    for (const field of this.views.keys()) field.touch(0, field.width - 1);
    this.paint(surfaces);
  }

  /** Карточки появились, ушли или сдвинулись. */
  sync(surfaces: readonly Surface[]): void {
    const shown = surfaces.filter(({ field }) => field.room > 0);
    const fields = new Set(shown.map(({ field }) => field));
    for (const [field, view] of this.views) if (!fields.has(field)) this.release(field, view);
    for (const surface of shown) {
      const view = this.views.get(surface.field) ?? this.acquire(surface.field);
      if (view) this.place(view, surface);
    }
    this.paint(shown);
  }

  /** Перерисовывает только изменившиеся столбцы. */
  paint(surfaces: readonly Surface[]): void {
    for (const surface of surfaces) {
      const { field } = surface;
      const view = this.views.get(field);
      if (!view || !field.dirty) continue;
      this.resize(view, surface);
      const from = field.dirtyFrom - MARGIN;
      const to = Math.min(field.width - 1, field.dirtyTo + MARGIN);
      drawField(view.ctx, field, { dpr: this.dpr, above: view.above, from, to }, this.palette);
      field.markDrawn();
      this.placeBand(view, surface);
    }
  }

  dispose(): void {
    for (const [field, view] of this.views) this.release(field, view);
    for (const { canvas, hit } of this.spare) {
      canvas.width = 0;
      canvas.remove();
      hit.remove();
    }
    this.spare.length = 0;
  }

  private acquire(field: SnowField): PileView | null {
    let view = this.spare.pop();
    if (!view) {
      const canvas = document.createElement('canvas');
      // willReadFrequently — холст без видеокарты: Chrome рисует его вместе со
      // страницей, а не отдельным слоем, и на слабых Android кадров теряется меньше.
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', zIndex: '2' });
      const hit = document.createElement('div');
      hit.dataset.snowGrab = '';
      Object.assign(hit.style, {
        position: 'absolute',
        left: '0',
        top: '0',
        zIndex: '2',
        cursor: 'grab',
        // Вверх-вниз палец листает страницу, вбок — катает снег.
        touchAction: 'pan-y',
      });
      keepFromBrowser(hit, this.isBusy);
      hit.addEventListener('pointerdown', this.onPress);
      view = { canvas, ctx, hit, above: 0, place: '', band: '' };
    }
    view.above = 0;
    view.place = '';
    view.band = '';
    if (!view.canvas.parentNode) this.pageLayer.append(view.canvas, view.hit);
    view.canvas.style.display = 'block';
    view.hit.style.display = 'block';
    view.hit.style.pointerEvents = this.grabbable ? 'auto' : 'none';
    this.views.set(field, view);
    field.touch(0, field.width - 1);
    return view;
  }

  private release(field: SnowField, view: PileView): void {
    this.views.delete(field);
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

  /** Холст под нынешнюю высоту сугроба; растёт ступенями, чтобы не пересоздаваться. */
  private resize(view: PileView, surface: Surface): void {
    const { field } = surface;
    const needed = field.peak() + TOP_ROOM;
    const cssHeight = (above: number) => above + Math.ceil(field.radius) + LIP + 2;
    const cssWidth = field.width + OVERHANG * 2;
    const width = Math.round(cssWidth * this.dpr);
    if (needed > view.above || view.canvas.width !== width) {
      view.above = Math.max(view.above, Math.ceil(needed / 12) * 12);
      const css = cssHeight(view.above);
      view.canvas.width = width;
      view.canvas.height = Math.round(css * this.dpr);
      view.canvas.style.width = `${cssWidth}px`;
      view.canvas.style.height = `${css}px`;
      field.touch(0, field.width - 1);
      this.place(view, surface);
    }
  }

  private place(view: PileView, surface: Surface): void {
    // Целые CSS-пиксели: дробный сдвиг слоя браузер при прокрутке округляет то в
    // одну сторону, то в другую, и снег подрагивал бы относительно карточки.
    const x = Math.round(surface.left);
    const place = `translate(${x - OVERHANG}px, ${Math.round(surface.top) - view.above}px)`;
    if (place !== view.place) {
      view.place = place;
      view.canvas.style.transform = place;
    }
    this.placeBand(view, surface);
  }

  private placeBand(view: PileView, { field, left, top }: Surface): void {
    // Полоска чуть заходит на карточку: под палец. Простое нажатие проходит сквозь неё.
    const inside = this.coarse ? 14 : 4;
    const snow = Math.ceil(field.peak() / 3) * 3 + 6;
    const height = this.coarse ? Math.max(snow, TOUCH_BAND - inside) : snow;
    const band = `${Math.round(left)}|${Math.round(top)}|${height}|${field.width}`;
    if (band === view.band) return;
    view.band = band;
    view.hit.style.transform = `translate(${Math.round(left)}px, ${Math.round(top) - height}px)`;
    view.hit.style.width = `${field.width}px`;
    view.hit.style.height = `${height + inside}px`;
  }
}
