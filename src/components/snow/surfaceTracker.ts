import {
  createPile,
  fillPile,
  headroomAbove,
  type Rect,
  resizePile,
  type SnowPile,
} from './snowPile';

/**
 * Поверхности, на которые ложится снег, и зоны, над которыми он не виден.
 *
 * Поверхность подключается атрибутом `data-snow-surface` или классом
 * `bento-card` / `card` — это тот же общий примитив карточки, только в CSS.
 * `data-snow-surface="off"` отключает. Закреплённое на экране (шапка, нижняя
 * панель) поверхностью не бывает: снег карточек проезжал бы сквозь его сугроб.
 *
 * Координаты — относительно слоя сугробов, а не экрана: слой лежит в самом
 * документе и едет вместе с карточками, поэтому прокрутка здесь не участвует.
 * Перемер нужен, только когда сдвинулась сама разметка.
 */
const SURFACES = [
  '[data-snow-surface]',
  '.bento-card',
  '.bento-card-hover',
  '.bento-card-glow',
  '.card',
  // Карточки списков админки: общего класса у них нет, только один и тот же набор.
  'main .rounded-xl.border.bg-dark-800\\/50',
].join(', ');
const FIELDS = 'input, textarea, select, table, [role="table"], [contenteditable="true"]';
const OVERLAYS = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';

/** Страховка на случай сдвига, о котором браузер не сообщил. */
const HEARTBEAT_MS = 1000;
/** Тексты и поля перемеряются реже: от них зависит только, где гаснут снежинки. */
const ZONES_EVERY_MS = 3000;
/** Сколько следить за карточкой покадрово после начала перехода или анимации. */
const FOLLOW_MS = 350;
const RESCAN_MIN_MS = 200;
const RESCAN_MAX_MS = 5000;
/** Поиск поверхностей занимает не больше ~3 % времени, как бы часто ни менялась страница. */
const RESCAN_COST_FACTOR = 33;
/** Больше — страница считается списком: снежинки гаснут над всей колонкой контента. */
const MAX_ZONES = 400;
const MAX_CANDIDATES = 400;
const MIN_WIDTH = 72;
const MIN_ROOM = 2.5;
/** Без сведений о тексте над карточкой сугроб держится ниже обычных отступов. */
const CROWDED_ROOM = 5;

export interface Surface {
  element: Element;
  radius: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** Доля полной высоты, которая помещается под соседом сверху. */
  scale: number;
  pile: SnowPile;
}

/** Поле ввода, таблица или текст: снежинки здесь не рисуются. */
export type Zone = Rect;

export interface SurfaceTracker {
  surfaces: readonly Surface[];
  zones: readonly Zone[];
  /** Где сейчас на экране начало координат страницы. */
  pageTop: () => number;
  dispose: () => void;
}

/** Пауза до следующего поиска: чем дороже был прошлый, тем реже. */
export function rescanDelay(lastCostMs: number): number {
  return Math.min(RESCAN_MAX_MS, Math.max(RESCAN_MIN_MS, lastCostMs * RESCAN_COST_FACTOR));
}

/** Появились или исчезли элементы, а не просто сменился текст внутри них. */
export function changesElements(
  records: ReadonlyArray<Pick<MutationRecord, 'addedNodes' | 'removedNodes'>>,
): boolean {
  const hasElement = (nodes: NodeList) => {
    for (let i = 0; i < nodes.length; i++) if (nodes[i].nodeType === 1) return true;
    return false;
  };
  return records.some((record) => hasElement(record.addedNodes) || hasElement(record.removedNodes));
}

/** Едет ли элемент вместе со страницей: не закреплён и не внутри прокручиваемого блока. */
function scrollsWithPage(element: Element): boolean {
  let node: Element | null = element;
  while (node && node !== document.body) {
    const style = getComputedStyle(node);
    if (style.position === 'fixed' || style.position === 'sticky') return false;
    if (node !== element && /auto|scroll/.test(style.overflowY + style.overflowX)) return false;
    node = node.parentElement;
  }
  return true;
}

/** Поля и элементы с текстом; null — их слишком много, чтобы следить за каждым. */
function zoneElementsOf(main: Element): Set<Element> | null {
  const found = new Set<Element>();
  for (const field of main.querySelectorAll(FIELDS)) {
    found.add(field);
    if (found.size > MAX_ZONES) return null;
  }
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    if (parent && walker.currentNode.nodeValue?.trim()) found.add(parent);
    if (found.size > MAX_ZONES) return null;
  }
  return found;
}

export function createSurfaceTracker(options: {
  maxHeight: number;
  maxSurfaces: number;
  /** Слой сугробов в документе: от него отсчитываются координаты. */
  pageLayer: Element;
  /** Сугробы сразу полные. */
  prefilled: () => boolean;
  onMeasure: () => void;
}): SurfaceTracker {
  const { maxHeight, maxSurfaces, pageLayer, prefilled, onMeasure } = options;
  const surfaceElements = new Set<Element>();
  /** Радиус угла поверхности; null — снег на неё не ложится. */
  const radii = new WeakMap<Element, number | null>();
  let zoneElements = new Set<Element>();
  const near = new Set<Element>();
  /** Сугробы помнятся по элементу, чтобы уехавшая за экран карточка не оголялась. */
  const pilesByElement = new WeakMap<Element, SnowPile>();
  const textRange = document.createRange();

  let surfaces: Surface[] = [];
  let zones: Zone[] = [];
  let crowded = false;
  let main: Element | null = null;
  let pageTop = 0;
  let pageTopScroll = 0;
  let zonesMeasuredAt = Number.NEGATIVE_INFINITY;
  let followUntil = 0;
  let followFrame = 0;
  let rescanTimer: ReturnType<typeof setTimeout> | undefined;
  let rescanCost = 0;

  /** getComputedStyle — один раз на элемент и только у близких к экрану. */
  const radiusOf = (element: Element): number | null => {
    let radius = radii.get(element);
    if (radius === undefined) {
      radius = scrollsWithPage(element)
        ? Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0
        : null;
      radii.set(element, radius);
    }
    return radius;
  };

  const pileFor = (element: Element, radius: number, width: number): SnowPile => {
    let pile = pilesByElement.get(element);
    if (!pile) {
      pile = createPile(width, radius, maxHeight);
      if (prefilled()) fillPile(pile);
    } else if (Math.abs(pile.width - width) > 1.5) {
      pile = resizePile(pile, width, radius, maxHeight);
      if (prefilled()) fillPile(pile);
    }
    pilesByElement.set(element, pile);
    return pile;
  };

  const measureZones = (origin: DOMRect) => {
    const next: Zone[] = [];
    const add = (box: DOMRect) => {
      if (box.width === 0 || box.height === 0) return;
      next.push({
        left: box.left - origin.left,
        top: box.top - origin.top,
        right: box.right - origin.left,
        bottom: box.bottom - origin.top,
      });
    };
    if (crowded) {
      if (main) add(main.getBoundingClientRect());
    } else {
      for (const element of zoneElements) {
        if (!near.has(element) || !element.isConnected) continue;
        if (element.matches(FIELDS)) add(element.getBoundingClientRect());
        else {
          // У текста нужны границы строк, а не блока во всю ширину карточки.
          textRange.selectNodeContents(element);
          add(textRange.getBoundingClientRect());
        }
      }
      // Диапазон не должен удерживать удалённый со страницы узел.
      textRange.selectNodeContents(pageLayer);
    }
    zones = next;
  };

  /** Одна пачка чтений без записи в DOM; запись — после, в onMeasure. */
  const measure = (withZones = false) => {
    const now = performance.now();
    const origin = pageLayer.getBoundingClientRect();
    const { innerWidth, innerHeight } = window;
    pageTop = origin.top;
    pageTopScroll = window.scrollY;
    if (withZones || now - zonesMeasuredAt > ZONES_EVERY_MS) {
      zonesMeasuredAt = now;
      measureZones(origin);
    }

    const next: Surface[] = [];
    for (const element of near) {
      if (!surfaceElements.has(element) || !element.isConnected) continue;
      const radius = radiusOf(element);
      if (radius === null) continue;
      const box = element.getBoundingClientRect();
      // Шире экрана — содержимое ездит вбок, край не настоящий.
      if (box.height === 0 || box.width < MIN_WIDTH || box.width > innerWidth + 2) continue;
      next.push({
        element,
        radius,
        left: box.left - origin.left,
        top: box.top - origin.top,
        right: box.right - origin.left,
        bottom: box.bottom - origin.top,
        scale: 1,
        pile: pileFor(element, radius, box.width),
      });
    }

    const middle = innerHeight / 2 - origin.top;
    const distance = (surface: Surface) => Math.abs(surface.top - middle);
    if (next.length > maxSurfaces) {
      next.sort((a, b) => distance(a) - distance(b));
      next.length = maxSurfaces;
    }

    const above: Rect[] = crowded ? next : [...next, ...zones];
    const limit = crowded ? CROWDED_ROOM : maxHeight;
    for (const surface of next) {
      const room = headroomAbove(surface, above, limit);
      surface.scale = room < MIN_ROOM ? 0 : room / maxHeight;
    }
    surfaces = next;
    onMeasure();
  };

  const follow = () => {
    followFrame = 0;
    const last = performance.now() >= followUntil;
    measure(last);
    if (!last) followFrame = requestAnimationFrame(follow);
  };
  /** Мерить каждый кадр ближайшие `ms`: карточка едет или анимируется. */
  const followFor = (ms: number) => {
    followUntil = Math.max(followUntil, performance.now() + ms);
    if (!followFrame) followFrame = requestAnimationFrame(follow);
  };

  const intersection = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          near.add(entry.target);
          if (surfaceElements.has(entry.target)) resize.observe(entry.target);
        } else {
          near.delete(entry.target);
          resize.unobserve(entry.target);
        }
      }
      measure(true);
    },
    // Экран запаса с каждой стороны: при быстрой прокрутке карточка въезжает уже со снегом.
    { rootMargin: '100% 0px' },
  );

  // Наблюдатель срабатывает после раскладки, но до отрисовки: сугробы встают на
  // новое место в том же кадре, в котором блок свернулся или догрузился.
  const resize = new ResizeObserver(() => measure());
  resize.observe(document.body);

  const forget = (element: Element) => {
    intersection.unobserve(element);
    resize.unobserve(element);
    near.delete(element);
    surfaceElements.delete(element);
  };

  const rescan = () => {
    clearTimeout(rescanTimer);
    rescanTimer = undefined;
    const startedAt = performance.now();

    const nextMain = document.querySelector('main');
    if (nextMain !== main) {
      if (main) resize.unobserve(main);
      if (nextMain) resize.observe(nextMain);
      main = nextMain;
    }

    const found = new Set<Element>();
    for (const element of document.querySelectorAll(SURFACES)) {
      if (found.size >= MAX_CANDIDATES) break;
      if (element.getAttribute('data-snow-surface') === 'off') continue;
      // Карточка в карточке: снег лёг бы посреди содержимого внешней.
      if (element.parentElement?.closest(SURFACES) || element.closest(OVERLAYS)) continue;
      found.add(element);
    }
    const nextZones = main ? zoneElementsOf(main) : new Set<Element>();
    crowded = nextZones === null;
    const nextZoneElements = nextZones ?? new Set<Element>();

    for (const element of surfaceElements) if (!found.has(element)) forget(element);
    for (const element of zoneElements) {
      if (nextZoneElements.has(element) || found.has(element)) continue;
      intersection.unobserve(element);
      near.delete(element);
    }
    for (const element of found) {
      if (surfaceElements.has(element)) continue;
      surfaceElements.add(element);
      intersection.observe(element);
    }
    for (const element of nextZoneElements) {
      if (!zoneElements.has(element)) intersection.observe(element);
    }
    zoneElements = nextZoneElements;
    zonesMeasuredAt = Number.NEGATIVE_INFINITY;
    rescanCost = performance.now() - startedAt;
    followFor(0);
  };

  const content = new MutationObserver((records) => {
    // Ушла страница — её сугробы уходят в том же кадре, не дожидаясь поиска.
    const left = surfaces.filter((surface) => surface.element.isConnected);
    if (left.length !== surfaces.length) {
      surfaces = left;
      onMeasure();
    }
    if (!changesElements(records.filter(({ target }) => target !== pageLayer))) return;
    if (main && !main.isConnected) rescanCost = 0;
    rescanTimer ??= setTimeout(rescan, rescanDelay(rescanCost));
  });
  content.observe(document.body, { childList: true, subtree: true });

  // Шторки закрепляют body через style: слой едет вместе с ним, но снежинкам
  // нужно знать, где теперь страница.
  const pageLock = new MutationObserver(() => measure());
  pageLock.observe(document.body, { attributes: true, attributeFilter: ['style', 'class'] });

  const onTransition = (event: TransitionEvent) => {
    if (/transform|scale|translate|height|margin/.test(event.propertyName)) {
      if (movesSurface(event.target)) followFor(FOLLOW_MS);
    }
  };
  const onAnimation = (event: Event) => {
    if (movesSurface(event.target)) followFor(FOLLOW_MS * 2);
  };
  // framer-motion двигает карточку из JS, событий перехода у неё нет: следим,
  // когда указатель вошёл в карточку, вышел из неё или нажал.
  let hovered: Element | null = null;
  const onPress = (event: Event) => {
    const card = event.target instanceof Element ? event.target.closest(SURFACES) : null;
    if (event.type === 'pointerover' && card === hovered) return;
    if (card || hovered) followFor(FOLLOW_MS);
    hovered = card;
  };
  /** Анимация внутри карточки (спиннер, полоска) её краёв не двигает. */
  const movesSurface = (target: EventTarget | null) =>
    target instanceof Element &&
    (surfaceElements.has(target) || !target.closest(SURFACES)) &&
    surfaces.some(({ element }) => target === element || target.contains(element));

  const passive = { passive: true } as const;
  document.addEventListener('transitionrun', onTransition, passive);
  document.addEventListener('animationstart', onAnimation, passive);
  document.addEventListener('pointerover', onPress, passive);
  document.addEventListener('pointerdown', onPress, passive);
  document.addEventListener('pointerup', onPress, passive);

  const heartbeat = setInterval(() => {
    if (!document.hidden) measure();
  }, HEARTBEAT_MS);

  rescan();

  return {
    get surfaces() {
      return surfaces;
    },
    get zones() {
      return zones;
    },
    pageTop: () => pageTop + pageTopScroll - window.scrollY,
    dispose() {
      clearTimeout(rescanTimer);
      clearInterval(heartbeat);
      cancelAnimationFrame(followFrame);
      intersection.disconnect();
      resize.disconnect();
      content.disconnect();
      pageLock.disconnect();
      document.removeEventListener('transitionrun', onTransition);
      document.removeEventListener('animationstart', onAnimation);
      document.removeEventListener('pointerover', onPress);
      document.removeEventListener('pointerdown', onPress);
      document.removeEventListener('pointerup', onPress);
    },
  };
}
