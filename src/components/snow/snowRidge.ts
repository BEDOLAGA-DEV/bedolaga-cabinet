/** Вал снега, который указатель сгребает перед собой, пока ведёт вдоль карточки. */
import { clamp, type SnowField, THIN_LAYER } from './snowField';

/** Столько снега вал уносит с собой, остальное просыпается по бокам. */
const MOST = 1100;
/** Быстрее этого снег не сгребается, а разлетается. */
const FLYING_SPEED = 450;
const REACH = 12;
const PALM = 7;
/** В глубоком снегу рука вырывает яму с откосами, а не соскребает всё до карточки. */
const PIT = 10;
const BELOW_HAND = 26;

/** Сорванный снег: сколько, откуда (координаты карточки, высота вверх) и куда летит. */
export interface Spray {
  amount: number;
  x: number;
  height: number;
  vx: number;
  vy: number;
  spread: number;
  scatter: number;
}

export class SnowRidge {
  amount = 0;
  way: 1 | -1 = 1;
  /** Сколько рука прошла с этим валом. */
  travelled = 0;
  private back = 0;
  private halfWidth = 0;
  private shown: [number, number] | null = null;
  private jolt = 0;
  private sinceClod = 0;

  constructor(readonly field: SnowField) {}

  get front(): number {
    return this.back + this.way * (2 + this.halfWidth);
  }

  /**
   * Указатель прошёл из x − dx в x на высоте `height` над краем.
   * Возвращает снег, который при этом разлетелся.
   */
  plow(x: number, dx: number, height: number, speed: number): Spray[] {
    const { field } = this;
    const way = dx < 0 ? -1 : 1;
    if (way !== this.way) this.letGo();
    if (this.amount === 0) this.way = way;

    // Чем тяжелее вал, тем ниже он гребёт: высота руки уже не важна.
    const level = clamp(Math.min(height - PALM, 30 - this.amount * 0.4), 0, 30);
    let taken = 0;
    field.around(x, PIT + 44, (i) => {
      const depth = field.depth[i];
      if (depth <= THIN_LAYER * 1.4) {
        if (Math.abs(i - x) > REACH) return;
        taken += field.cut(i, Math.max(0.9, level + (i - x) ** 2 * 0.22), 0.35);
        return;
      }
      const aside = Math.max(0, Math.abs(i - x) - PIT);
      field.undermine(i, Math.max(0.9, height - BELOW_HAND, 0) + aside * 1.5);
    });
    this.back = x;
    this.amount += taken * Math.max(0, 1 - this.amount / MOST);
    this.travelled += Math.abs(dx);

    const sprays: Spray[] = [];
    if (this.amount < 0.5) return sprays;
    const height0 = this.height();
    const windy = clamp((speed - FLYING_SPEED) / 650, 0, 1) ** 2;
    const torn = Math.min(this.amount, this.amount * Math.abs(dx) * 0.035 * windy);
    if (torn > 0) {
      sprays.push(this.spray(torn, height0, speed * 0.6, 70 + speed * 0.2, 40));
    }
    // У края карточки сгребать некуда: вал ссыпается вниз.
    const beyond = this.way > 0 ? this.front - field.width : -this.front;
    let spilled = 0;
    if (beyond > 0) {
      spilled = Math.min(this.amount, Math.abs(dx) * (4 + this.amount / 14));
      sprays.push(this.spray(spilled, height0 * 0.4, Math.min(150, 30 + speed / 2), 0, 14));
    }
    this.amount -= torn + spilled;

    this.sinceClod += taken + (Math.abs(dx) * this.amount) / 250;
    if (this.sinceClod > 80) {
      this.sinceClod = Math.random() * 45;
      this.jolt = 1;
      const share = 0.3 + Math.min(0.7, this.amount / 900);
      sprays.push(this.spray(5 + share * 12, height0, speed * 1.1 + 30, 75, 25));
    }
    return sprays;
  }

  private height(): number {
    const { field, amount } = this;
    const ahead = Math.min(9, field.depthAt(this.back + this.way * (this.halfWidth * 2 + 6)));
    return ahead * 0.75 * Math.min(1, amount / 30) + Math.sqrt(amount * 0.2);
  }

  private spray(amount: number, height: number, vx: number, up: number, scatter: number): Spray {
    const x = this.back + this.way * this.halfWidth * 1.4;
    return { amount, x, height: height + 1, vx: this.way * vx, vy: -up, spread: 5, scatter };
  }

  /** Форма вала на этот кадр: купол перед указателем, чуть комковатый. */
  shape(seconds: number): void {
    this.hide();
    this.jolt *= Math.exp(-14 * seconds);
    if (this.amount <= 0) return;
    const { field } = this;
    const swell = Math.sqrt(this.amount * 0.2);
    const height = this.height() * (1 - 0.1 * this.jolt);
    this.halfWidth = (4 * Math.min(1, this.amount / 30) + swell * 1.25) * (1 + 0.08 * this.jolt);
    const center = this.front;
    field.around(center, this.halfWidth, (i) => {
      const dome = Math.max(0, 1 - Math.abs((i - center) / this.halfWidth) ** 2.3) ** 0.6;
      const lumps =
        (Math.abs(Math.sin(i / 3.9)) + 0.4 * Math.sin(i / 1.7)) * Math.min(1, swell / 7);
      field.ridge[i] = Math.max(0, height * dome + lumps * Math.sqrt(dome));
    });
    this.shown = [center - this.halfWidth - 1, center + this.halfWidth + 1];
    field.touch(...this.shown);
  }

  private hide(): void {
    if (!this.shown) return;
    const [from, to] = this.shown;
    this.field.around((from + to) / 2, (to - from) / 2 + 1, (i) => {
      this.field.ridge[i] = 0;
    });
    this.field.touch(from, to);
    this.shown = null;
  }

  /** Указатель ушёл: вал остаётся лежать на карточке. */
  letGo(): void {
    const { field } = this;
    for (let i = 0; i < field.width; i++) {
      if (field.ridge[i] > field.depth[i]) field.add(i, field.ridge[i] - field.depth[i]);
    }
    this.clear();
  }

  clear(): void {
    this.hide();
    this.amount = 0;
    this.travelled = 0;
    this.halfWidth = 0;
  }
}
