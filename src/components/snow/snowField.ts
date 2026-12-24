/**
 * Снег на верхнем крае карточки: высота в каждом пикселе ширины. Намело, примяли,
 * срыли, осыпалось. Без canvas и DOM, поэтому проверяется тестами.
 *
 * x — от левого края карточки, высоты — вверх от её края, всё в CSS-пикселях.
 * Количество снега измеряется площадью: пиксель ширины на пиксель высоты.
 */
export type RandomSource = () => number;

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Тонкий слой ложится быстро, большой сугроб поверх него — заметно дольше. */
const THIN_LAYER = 9;
const THIN_SECONDS = 24;
const DEEP_SECONDS = 150;
/** Страница открывается уже припорошенной: играть можно сразу. */
const FIRST_SNOW = 0.55;
/** К боковым краям сугроб сходит на нет на такой ширине. */
const TAPER = 26;
/** Утоптанный снег ниже этой доли прежней высоты не проминается. */
const PACKED = 0.3;
const CALM_SECONDS = 6;
const VISIBLE_CHANGE = 0.12;

export const clamp = (value: number, from: number, to: number) =>
  Math.min(to, Math.max(from, value));

export function smoothstep(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/** На сколько край опущен из-за скругления угла. */
export function cornerDrop(x: number, width: number, radius: number): number {
  const inside = clamp(Math.min(x, width - x), 0, radius);
  const dx = radius - inside;
  return radius - Math.sqrt(Math.max(0, radius * radius - dx * dx));
}

/** Не даёт снегу зарасти под комом: в точке x высота не больше height. */
export interface Hollow {
  x: number;
  halfWidth: number;
  height: number;
}

export class SnowField {
  readonly width: number;
  /** Насколько край карточки ниже её верха: скруглённые углы. */
  readonly drop: Float32Array;
  readonly depth: Float32Array;
  /** Вал, который гонит перед собой указатель: рисуется вместе со снегом. */
  readonly ridge: Float32Array;
  /** Столько места над карточкой: выше снегу расти нельзя. */
  room = 0;
  /** Больше не растёт, пока его не тронут. */
  settled = false;
  /** Что пора перерисовать: столбцы от и до. */
  dirtyFrom = 0;
  dirtyTo: number;

  private readonly shape: Float32Array;
  private readonly full: Float32Array;
  private readonly packed: Float32Array;
  /** Рыхлость, 0…1: потревоженный снег осыпается, пока не слежится. */
  private readonly loose: Float32Array;
  private readonly seen: Float32Array;
  private looseFrom = Number.POSITIVE_INFINITY;
  private looseTo = -1;
  private calm = 0;

  constructor(
    width: number,
    readonly radius: number,
    private readonly random: RandomSource = Math.random,
    previous?: SnowField,
  ) {
    this.width = Math.max(2, Math.ceil(width));
    const make = () => new Float32Array(this.width);
    this.drop = make().map((_, x) => cornerDrop(x + 0.5, this.width, radius));
    this.depth = make();
    this.ridge = make();
    this.full = make();
    this.packed = make();
    this.loose = make();
    this.seen = make();
    this.dirtyTo = this.width - 1;

    if (previous) {
      // Та же карточка другой ширины: форма и наметённое сохраняются.
      const from = (x: number) =>
        Math.min(previous.width - 1, Math.floor((x * previous.width) / this.width));
      this.shape = make().map((_, x) => previous.shape[from(x)]);
      this.depth.forEach((_, x) => {
        this.depth[x] = previous.depth[from(x)];
      });
      this.setRoom(previous.room);
    } else this.shape = this.drawShape();
  }

  private drawShape(): Float32Array {
    const { random } = this;
    const waves = [
      { length: 320 + random() * 260, phase: random() * 7, weight: 0.24 },
      { length: 120 + random() * 80, phase: random() * 7, weight: 0.13 },
      { length: 41 + random() * 20, phase: random() * 7, weight: 0.04 },
    ];
    return new Float32Array(this.width).map((_, x) => {
      let level = 0.62;
      for (const { length, phase, weight } of waves) {
        level += Math.sin((x / length) * Math.PI * 2 + phase) * weight;
      }
      const inside = Math.min(x, this.width - 1 - x) - this.radius * 0.22;
      const edge = clamp(inside / Math.max(TAPER, this.radius * 1.2), 0, 1);
      return clamp(level, 0.2, 1) * Math.sqrt(edge * (2 - edge));
    });
  }

  setRoom(room: number): void {
    const first = this.room === 0 && this.depth.every((height) => height === 0);
    if (Math.abs(room - this.room) < 0.5 && !first) return;
    this.room = room;
    for (let x = 0; x < this.width; x++) {
      this.full[x] = this.shape[x] * room;
      if (first) this.depth[x] = this.thin(x) * FIRST_SNOW;
      else this.depth[x] = Math.min(this.depth[x], room);
    }
    this.wake();
    this.touch(0, this.width - 1);
  }

  /** До какой высоты снег нарастает быстро. */
  private thin(x: number): number {
    return Math.min(this.full[x], (THIN_LAYER * this.shape[x]) / 0.62);
  }

  has(x: number): boolean {
    return x >= 0 && x < this.width;
  }

  depthAt(x: number): number {
    return this.has(x) ? this.depth[Math.floor(x)] : 0;
  }

  /** Самое высокое место на отрезке — с валом. */
  peak(from = 0, to = this.width - 1): number {
    let peak = 0;
    for (let x = Math.max(0, Math.floor(from)); x <= Math.min(this.width - 1, to); x++) {
      peak = Math.max(peak, this.depth[x], this.ridge[x]);
    }
    return peak;
  }

  total(): number {
    return this.depth.reduce((sum, height) => sum + height, 0);
  }

  /** Обходит столбцы вокруг x. */
  around(x: number, reach: number, visit: (column: number) => void): void {
    const last = Math.min(this.width - 1, Math.floor(x + reach));
    for (let i = Math.max(0, Math.ceil(x - reach)); i <= last; i++) visit(i);
  }

  /** Срыть столбец до высоты `to`. Возвращает снятый снег. */
  cut(x: number, to: number, looseness = 0): number {
    const taken = this.depth[x] - Math.max(0, to);
    if (taken <= 0) return 0;
    this.depth[x] -= taken;
    this.packed[x] = Math.min(this.packed[x], this.depth[x]);
    this.stir(x, looseness);
    this.touch(x, x);
    this.wake();
    return taken;
  }

  /** Примять: снег остаётся на месте, но становится ниже и плотнее. */
  press(x: number, to: number): number {
    const least = Math.max(this.packed[x], this.depth[x] * PACKED);
    const pressed = this.depth[x] - Math.max(to, least);
    if (pressed <= 0.01) return 0;
    this.packed[x] = least;
    this.depth[x] -= pressed;
    this.touch(x, x);
    this.wake();
    return pressed;
  }

  add(x: number, amount: number, looseness = 1): void {
    if (!this.has(x) || amount <= 0) return;
    // В тесном месте куча не лезет на текст над карточкой.
    const limit = Math.max(this.depth[x], this.room, 12);
    this.depth[x] = Math.min(limit, this.depth[x] + amount);
    this.stir(x, looseness);
    this.touch(x, x);
    this.wake();
  }

  /** Высыпать кучкой: `amount` снега, купол шириной 2 × reach. */
  heap(amount: number, x: number, reach: number): void {
    const height = (amount * 15) / (16 * reach);
    this.around(x, reach, (i) => this.add(i, height * (1 - ((i - x) / reach) ** 2) ** 2));
  }

  private stir(x: number, looseness: number): void {
    if (looseness <= 0) return;
    this.loose[x] = Math.max(this.loose[x], looseness);
    this.looseFrom = Math.min(this.looseFrom, x);
    this.looseTo = Math.max(this.looseTo, x);
  }

  touch(from: number, to: number): void {
    this.dirtyFrom = Math.min(this.dirtyFrom, Math.max(0, Math.floor(from)));
    this.dirtyTo = Math.max(this.dirtyTo, Math.min(this.width - 1, Math.ceil(to)));
  }

  get dirty(): boolean {
    return this.dirtyTo >= this.dirtyFrom;
  }

  markDrawn(): void {
    this.dirtyFrom = this.width;
    this.dirtyTo = -1;
    this.seen.set(this.depth);
  }

  private wake(): void {
    this.settled = false;
    this.calm = 0;
  }

  get crumbling(): boolean {
    return this.looseTo >= this.looseFrom;
  }

  /** Осыпание рыхлого: крутые края сглаживаются, количество снега не меняется. */
  crumble(seconds: number): void {
    if (!this.crumbling) return;
    const { depth, loose, width } = this;
    let from = width;
    let to = -1;
    for (let x = this.looseFrom; x <= this.looseTo; x++) {
      loose[x] = Math.max(0, loose[x] - seconds * 3.5);
      if (loose[x] === 0) continue;
      from = Math.min(from, x);
      to = Math.max(to, x);
    }
    this.looseFrom = from === width ? Number.POSITIVE_INFINITY : from;
    this.looseTo = to;
    if (to < 0) return;

    let left = Math.max(0, from - 1);
    let right = Math.min(width - 2, to);
    for (let pass = Math.round(clamp(seconds * 240, 1, 9)); pass > 0; pass--) {
      const [start, end] = [left, right];
      for (let x = start; x <= end; x++) {
        const softness = Math.max(loose[x], loose[x + 1]);
        const moved = (depth[x] - depth[x + 1]) * 0.22 * softness;
        if (Math.abs(moved) < 0.03) continue;
        depth[x] -= moved;
        depth[x + 1] += moved;
        // Осыпь тревожит и соседа, на которого легла.
        this.stir(moved > 0 ? x + 1 : x, softness * 0.88);
        left = Math.max(0, Math.min(left, x - 1));
        right = Math.min(width - 2, Math.max(right, x + 1));
      }
    }
    this.touch(left, right + 1);
  }

  /** Снег идёт. `hollows` — комья, под которыми не заметает. */
  grow(seconds: number, hollows: readonly Hollow[] = []): void {
    if (this.settled || this.room === 0) return;
    const thinShare = 1 - Math.exp(-seconds / THIN_SECONDS);
    const deepShare = 1 - Math.exp(-seconds / DEEP_SECONDS);
    let from = this.width;
    let to = -1;
    for (let x = 0; x < this.width; x++) {
      const thin = this.thin(x);
      const before = this.depth[x];
      let next = before;
      if (before < thin) next += (thin * 1.05 - before) * thinShare;
      else if (before < this.full[x]) next += (this.full[x] - before) * deepShare;
      for (const { x: center, halfWidth, height } of hollows) {
        const outside = Math.max(0, Math.abs(x - center) - halfWidth);
        if (outside < 40) next = Math.min(next, Math.max(before, height + outside * 0.9));
      }
      this.depth[x] = next;
      if (Math.abs(next - this.seen[x]) < VISIBLE_CHANGE) continue;
      from = Math.min(from, x);
      to = Math.max(to, x);
    }
    if (to >= 0) {
      this.touch(from, to);
      this.calm = 0;
    } else this.calm += seconds;
    if (this.calm > CALM_SECONDS) this.settled = true;
  }

  /** Наметено полностью — там, где снег не анимируется. */
  fill(): void {
    this.depth.set(this.full);
    this.settled = true;
    this.touch(0, this.width - 1);
  }
}

/** Сколько места над карточкой: снег не должен доставать до текста и полей над ней. */
export function headroomAbove(
  surface: Rect,
  obstacles: readonly Rect[],
  maxHeight: number,
): number {
  let room = maxHeight;
  for (const other of obstacles) {
    if (other === surface) continue;
    if (other.right <= surface.left || other.left >= surface.right) continue;
    if (other.top >= surface.top || other.bottom > surface.top + 1) continue;
    room = Math.min(room, surface.top - other.bottom - 1);
  }
  return Math.max(0, room);
}
