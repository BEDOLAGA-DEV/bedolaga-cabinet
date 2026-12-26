/**
 * Успевает ли устройство: решение по интервалам между кадрами.
 *
 * Не считаются медленными: возврат из фона (один длинный интервал) и экран,
 * который сам работает на 30 Гц (режим энергосбережения iOS). Рваные кадры и ровные
 * 30 бывают и из-за самой страницы (тяжёлый фон, запись экрана), поэтому сначала
 * проверка: снег на полсекунды убирается, и только если кадры стали лучше — виноват он.
 */
const WINDOW_MS = 1500;
const WARM_UP_MS = 1500;
/** После шага вниз кадры не разгоняются с нуля — ждать дольше незачем. */
const SHORT_WARM_UP_MS = 400;
const PROBE_MS = 600;
/** Длиннее — страница спала, а не тормозила. */
const GAP_MS = 400;
const FRAME_60 = 1000 / 60;
/** Медиана больше этой — меньше ~22 кадров в секунду, плавности нет. */
const HOPELESS_MS = 45;
/** Медиана больше этой — экран или страница идёт примерно в 30 кадров. */
const HALF_RATE_MS = 26;
const SLOW_SHARE = 0.2;
/** Без снега рваных кадров стало хотя бы на столько меньше — виноват снег. */
const RELIEF_SHARE = 0.5;
/** Страница рвёт кадры сама; снег проверяется снова, только если стало настолько хуже. */
const WORSE_BY = 0.2;
/** Рвётся каждый третий кадр — второе окно для верности не нужно. */
const SEVERE_SHARE = 0.33;

export type FrameVerdict = 'ok' | 'slow' | 'probe' | 'resume';

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Доля кадров, выбившихся из обычного для этого экрана ритма. */
function slowShare(frames: number[]): number {
  const typical = median(frames);
  if (typical > HOPELESS_MS) return 1;
  const limit = Math.max(FRAME_60, typical) * 1.4;
  return frames.filter((frame) => frame > limit).length / Math.max(1, frames.length);
}

export class FrameWatch {
  private frames: number[] = [];
  private elapsed = 0;
  private warmUp = WARM_UP_MS;
  private badWindows = 0;
  private gaps = 0;
  private probing = false;
  /** Проверено: 30 кадров — частота экрана, а не следствие снега. */
  private halfRateIsNative = false;
  /** Доля рваных кадров, из-за которой идёт проверка; null — проверяются ровные 30 кадров. */
  private suspectShare: number | null = null;
  /** Столько кадров страница рвёт и без снега. */
  private pageShare = 0;

  /** После паузы кадры снова разгоняются — их не судим. */
  restart(warmUp = WARM_UP_MS): void {
    this.clearWindow();
    this.warmUp = warmUp;
    this.badWindows = 0;
    this.probing = false;
  }

  push(delta: number): FrameVerdict {
    if (delta > GAP_MS) {
      this.gaps++;
      if (this.gaps >= 3) {
        this.gaps = 0;
        return 'slow';
      }
      const wasProbing = this.probing;
      this.restart();
      return wasProbing ? 'resume' : 'ok';
    }
    if (this.warmUp > 0) {
      this.warmUp -= delta;
      return 'ok';
    }
    this.frames.push(delta);
    this.elapsed += delta;
    if (this.probing) return this.elapsed >= PROBE_MS ? this.finishProbe() : 'ok';
    if (this.elapsed < WINDOW_MS) return 'ok';
    this.gaps = 0;
    return this.judge();
  }

  private judge(): FrameVerdict {
    const typical = median(this.frames);
    const share = slowShare(this.frames);
    this.clearWindow();
    const limit = this.pageShare > 0 ? this.pageShare + WORSE_BY : SLOW_SHARE;
    if (share >= limit) {
      this.badWindows++;
      if (this.badWindows < 2 && share < SEVERE_SHARE) return 'ok';
      this.badWindows = 0;
      this.suspectShare = share;
      this.probing = true;
      return 'probe';
    }
    this.badWindows = 0;
    if (typical > HALF_RATE_MS && !this.halfRateIsNative) {
      this.suspectShare = null;
      this.probing = true;
      return 'probe';
    }
    return 'ok';
  }

  private finishProbe(): FrameVerdict {
    const guilty =
      this.suspectShare === null
        ? median(this.frames) < HALF_RATE_MS
        : slowShare(this.frames) <= this.suspectShare * RELIEF_SHARE;
    if (this.suspectShare === null) this.halfRateIsNative = !guilty;
    else if (!guilty) this.pageShare = this.suspectShare;
    this.restart(SHORT_WARM_UP_MS);
    return guilty ? 'slow' : 'resume';
  }

  private clearWindow(): void {
    this.frames = [];
    this.elapsed = 0;
  }
}
