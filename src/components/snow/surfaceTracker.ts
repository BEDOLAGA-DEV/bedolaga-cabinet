import { createPile, headroomAbove, type Rect, resizePile, type SnowPile } from './snowPile';

/**
 * Поверхности, на которые ложится снег, и зоны, над которыми он не виден.
 *
 * Поверхность подключается атрибутом `data-snow-surface` (его ставят Card,
 * BentoCard и нижняя панель) или классом `bento-card` / `card` — это тот же
 * общий примитив карточки, только в CSS. `data-snow-surface="off"` отключает.
 * Непустое значение — имя: сугроб переживает перемонтирование элемента
 * (нижняя панель пересоздаётся на каждом переходе).
 */
const SURFACES = '[data-snow-surface], .bento-card, .bento-card-hover, .bento-card-glow, .card';
const FIELDS = 'input, textarea, select, table, [role="table"], [contenteditable="true"]';
const OVERLAYS = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';

/** Видимое перемеряется раз в секунду, а после изменений на странице — чаще. */
const IDLE_MEASURE_MS = 1000;
const BUSY_MEASURE_MS = 100;
const BUSY_FOR_MS = 700;
const RESCAN_DELAY_MS = 200;
/** Предел текстовых блоков; на больших админских списках снежинки гаснут над всей карточкой. */
const MAX_TEXTS = 500;
const MAX_ZONES = 160;
const MIN_WIDTH = 72;
const MIN_ROOM = 2.5;

export interface Surface {
  element: Element;
  /** Закреплена на экране: прокрутка её не двигает. */
  fixed: boolean;
  radius: number;
  left: number;
  /** Верх в координатах документа, у закреплённых — экрана. */
  top: number;
  right: number;
  bottom: number;
  /** Доля полной высоты, которая помещается под соседом сверху. */
  scale: number;
  opacity: number;
  pile: SnowPile;
}

/** Поле ввода, таблица или текст: снежинки здесь не рисуются. */
export type Zone = Rect;

interface Candidate {
  element: Element;
  fixed: boolean;
  radius: number;
  name: string;
}

export interface SurfaceTracker {
  surfaces: readonly Surface[];
  zones: readonly Zone[];
  /** Текста слишком много, чтобы следить за каждым блоком. */
  crowded: boolean;
  /** Вызывается из кадра анимации; сам решает, пора ли перемерить. */
  update: (now: number) => void;
  /** Перемерить сейчас, если страницу только что закрепили или отпустили под модалкой. */
  flush: () => void;
  /** Разметка сдвинулась: ближайшее время мерить чаще. */
  touch: () => void;
  dispose: () => void;
}

/** Закреплён ли элемент и не лежит ли он в прокручиваемом блоке (там край обрезан). */
function placement(element: Element): 'page' | 'fixed' | 'skip' {
  let node: Element | null = element;
  while (node && node !== document.body) {
    const style = getComputedStyle(node);
    if (style.position === 'fixed') {
      return node === element ? 'fixed' : 'skip';
    }
    if (node !== element && /auto|scroll/.test(style.overflowY + style.overflowX)) return 'skip';
    node = node.parentElement;
  }
  return 'page';
}

/** Элементы страницы, в которых непосредственно лежит текст. */
function textBlocks(): Element[] {
  const main = document.querySelector('main');
  if (!main) return [];
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  const found = new Set<Element>();
  while (found.size <= MAX_TEXTS && walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    if (parent && walker.currentNode.nodeValue?.trim()) found.add(parent);
  }
  return [...found];
}

export function createSurfaceTracker(options: {
  maxHeight: number;
  maxSurfaces: number;
}): SurfaceTracker {
  const { maxHeight, maxSurfaces } = options;
  const candidates = new Map<Element, Candidate>();
  const zoneElements = new Set<Element>();
  const visible = new Set<Element>();
  /** Сугробы помнятся по элементу, чтобы уехавшая за экран карточка не оголялась. */
  const pilesByElement = new WeakMap<Element, SnowPile>();
  const pilesByName = new Map<string, SnowPile>();

  let surfaces: Surface[] = [];
  let zones: Zone[] = [];
  let crowded = false;
  const textRange = document.createRange();
  let measuredAt = Number.NEGATIVE_INFINITY;
  let busyUntil = 0;
  let measureNow = true;
  let rescanTimer: ReturnType<typeof setTimeout> | undefined;

  const touch = () => {
    busyUntil = performance.now() + BUSY_FOR_MS;
  };

  const intersection = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      measureNow = true;
    },
    { rootMargin: '80px' },
  );

  // Высота контента меняется при догрузке, раскрытии блоков и смене ширины.
  const resize = new ResizeObserver(touch);
  resize.observe(document.body);

  const forget = (element: Element) => {
    intersection.unobserve(element);
    resize.unobserve(element);
    visible.delete(element);
    candidates.delete(element);
    zoneElements.delete(element);
  };

  const rescan = () => {
    rescanTimer = undefined;
    const found = new Set<Element>();
    for (const element of document.querySelectorAll(SURFACES)) {
      if (element.getAttribute('data-snow-surface') === 'off') continue;
      // Карточка в карточке: снег лёг бы посреди содержимого внешней.
      if (element.parentElement?.closest(SURFACES) || element.closest(OVERLAYS)) continue;
      found.add(element);
      if (candidates.has(element)) continue;
      const place = placement(element);
      const named = element.getAttribute('data-snow-surface') ?? '';
      if (place === 'skip' || (place === 'fixed' && !named)) {
        found.delete(element);
        continue;
      }
      candidates.set(element, {
        element,
        fixed: place === 'fixed',
        radius: Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0,
        name: named === 'true' ? '' : named,
      });
      intersection.observe(element);
      resize.observe(element);
    }
    const texts = textBlocks();
    crowded = texts.length > MAX_TEXTS;
    const nextZoneElements = [...document.querySelectorAll(FIELDS), ...(crowded ? [] : texts)];
    for (const element of nextZoneElements) {
      if (element.closest(OVERLAYS)) continue;
      found.add(element);
      if (zoneElements.has(element)) continue;
      zoneElements.add(element);
      intersection.observe(element);
    }
    for (const element of [...candidates.keys(), ...zoneElements]) {
      if (!found.has(element)) forget(element);
    }
    touch();
  };

  const pileFor = (candidate: Candidate, width: number): SnowPile => {
    const { element, name, radius } = candidate;
    const known = pilesByElement.get(element) ?? (name ? pilesByName.get(name) : undefined);
    let pile = known;
    if (!pile) pile = createPile(width, radius, maxHeight);
    else if (Math.abs(pile.width - width) > 1.5) {
      pile = resizePile(pile, width, radius, maxHeight);
    }
    pilesByElement.set(element, pile);
    if (name) pilesByName.set(name, pile);
    return pile;
  };

  /** Одна пачка чтений без записи в DOM — максимум одна раскладка на замер. */
  const measure = (now: number) => {
    measuredAt = now;
    measureNow = false;
    const { scrollY, innerWidth } = window;
    const nextZones: Zone[] = [];
    const nextSurfaces: Surface[] = [];
    const above: Rect[] = [];

    // Закреплённая панель — первой: лимит поверхностей не должен её вытеснить.
    const ordered = [...visible].sort(
      (a, b) =>
        Number(candidates.get(b)?.fixed ?? false) - Number(candidates.get(a)?.fixed ?? false),
    );
    for (const element of ordered) {
      if (!element.isConnected) continue;
      const candidate = candidates.get(element);
      if (!candidate && (!zoneElements.has(element) || nextZones.length >= MAX_ZONES)) continue;
      if (candidate && nextSurfaces.length >= maxSurfaces) continue;
      // У текста нужны границы строк, а не блока во всю ширину карточки.
      const isText = !candidate && !element.matches(FIELDS);
      if (isText) textRange.selectNodeContents(element);
      const box = (isText ? textRange : element).getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const shift = candidate?.fixed ? 0 : scrollY;
      const rect = {
        left: box.left,
        top: box.top + shift,
        right: box.right,
        bottom: box.bottom + shift,
      };
      if (!candidate) {
        nextZones.push(rect);
        above.push(rect);
        continue;
      }
      // Шире экрана — содержимое ездит вбок, край не настоящий.
      if (box.width < MIN_WIDTH || box.width > innerWidth + 2) continue;
      const surface: Surface = {
        element,
        fixed: candidate.fixed,
        radius: candidate.radius,
        ...rect,
        scale: 1,
        // Нижняя панель прячется прозрачностью (клавиатура, открытое меню).
        opacity: candidate.fixed ? Number(getComputedStyle(element).opacity) : 1,
        pile: pileFor(candidate, box.width),
      };
      nextSurfaces.push(surface);
      if (!candidate.fixed) above.push(surface);
    }

    for (const surface of nextSurfaces) {
      if (surface.fixed) continue;
      const room = headroomAbove(surface, above, maxHeight);
      surface.scale = room < MIN_ROOM ? 0 : room / maxHeight;
    }
    textRange.selectNodeContents(document.body);
    textRange.collapse(true);
    surfaces = nextSurfaces;
    zones = nextZones;
  };

  const content = new MutationObserver(() => {
    touch();
    rescanTimer ??= setTimeout(rescan, RESCAN_DELAY_MS);
  });
  content.observe(document.body, { childList: true, subtree: true });
  // Шторки закрепляют body через style: координаты документа сдвигаются разом.
  const pageLock = new MutationObserver(() => {
    measureNow = true;
  });
  pageLock.observe(document.body, { attributes: true, attributeFilter: ['style', 'class'] });

  const onTransition = (event: TransitionEvent) => {
    if (/transform|scale|translate|height|opacity|margin/.test(event.propertyName)) touch();
  };
  document.addEventListener('transitionrun', onTransition, { passive: true });
  document.addEventListener('transitionend', onTransition, { passive: true });
  document.addEventListener('animationend', touch, { passive: true });
  window.addEventListener('resize', touch, { passive: true });

  rescan();

  return {
    get surfaces() {
      return surfaces;
    },
    get zones() {
      return zones;
    },
    get crowded() {
      return crowded;
    },
    update(now) {
      const interval = now < busyUntil ? BUSY_MEASURE_MS : IDLE_MEASURE_MS;
      if (measureNow || now - measuredAt >= interval) measure(now);
    },
    flush() {
      if (measureNow) measure(performance.now());
    },
    touch,
    dispose() {
      clearTimeout(rescanTimer);
      intersection.disconnect();
      resize.disconnect();
      content.disconnect();
      pageLock.disconnect();
      document.removeEventListener('transitionrun', onTransition);
      document.removeEventListener('transitionend', onTransition);
      document.removeEventListener('animationend', touch);
      window.removeEventListener('resize', touch);
    },
  };
}
