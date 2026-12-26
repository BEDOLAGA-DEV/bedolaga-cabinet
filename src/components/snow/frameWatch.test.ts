import { describe, expect, it } from 'vitest';
import { type FrameVerdict, FrameWatch } from './frameWatch';

/** Крутит кадры, пока вердикт «ok», не дольше `limitMs`. */
function run(watch: FrameWatch, frames: number[], limitMs: number): FrameVerdict {
  let elapsed = 0;
  for (let i = 0; elapsed < limitMs; i++) {
    const delta = frames[i % frames.length];
    elapsed += delta;
    const verdict = watch.push(delta);
    if (verdict !== 'ok') return verdict;
  }
  return 'ok';
}

const MINUTE = 60_000;

describe('FrameWatch', () => {
  it('ровные 60 и 120 кадров и редкие рывки — не повод', () => {
    expect(run(new FrameWatch(), [16.7], MINUTE)).toBe('ok');
    expect(run(new FrameWatch(), [8.3], MINUTE)).toBe('ok');
    const rare = [...Array(19).fill(16.7), 50];
    expect(run(new FrameWatch(), rare, MINUTE)).toBe('ok');
  });

  it('рваные кадры, без снега ровно — виноват снег', () => {
    for (const frames of [[16.7, 16.7, 16.7, 33.4], [16.7, 50], [70]]) {
      const watch = new FrameWatch();
      expect(run(watch, frames, 6000)).toBe('probe');
      expect(run(watch, [16.7], 1000)).toBe('slow');
    }
  });

  it('рваные кадры и без снега — тормозит страница, снег остаётся', () => {
    const watch = new FrameWatch();
    expect(run(watch, [16.7, 16.7, 33.4], MINUTE)).toBe('probe');
    expect(run(watch, [16.7, 16.7, 33.4], 1000)).toBe('resume');
    expect(run(watch, [16.7, 16.7, 33.4], MINUTE)).toBe('ok');
  });

  it('со снегом стало заметно хуже, чем без него, — проверяем снова', () => {
    const watch = new FrameWatch();
    run(watch, [16.7, 16.7, 16.7, 33.4], MINUTE);
    run(watch, [16.7, 16.7, 16.7, 33.4], 1000);
    expect(run(watch, [16.7, 50], MINUTE)).toBe('probe');
    expect(run(watch, [16.7], 1000)).toBe('slow');
  });

  it('ровные 30 кадров: пауза снега не помогла — такой экран, больше не проверяем', () => {
    const watch = new FrameWatch();
    expect(run(watch, [33.3], MINUTE)).toBe('probe');
    expect(run(watch, [33.3], 1000)).toBe('resume');
    expect(run(watch, [33.3], MINUTE)).toBe('ok');
  });

  it('ровные 30 кадров: без снега стало 60 — виноват снег', () => {
    const watch = new FrameWatch();
    expect(run(watch, [33.3], MINUTE)).toBe('probe');
    expect(run(watch, [16.7], 1000)).toBe('slow');
  });

  it('экран на 30 Гц, где кадры ещё и рвутся, — проверяем снег', () => {
    const watch = new FrameWatch();
    run(watch, [33.3], MINUTE);
    run(watch, [33.3], 1000);
    expect(run(watch, [33.3, 33.3, 66.7], MINUTE)).toBe('probe');
  });

  it('возврат из фона не считается', () => {
    const watch = new FrameWatch();
    for (let i = 0; i < 20; i++) {
      expect(watch.push(30_000)).toBe('ok');
      expect(run(watch, [16.7], 5000)).toBe('ok');
    }
  });

  it('пауза посреди проверки размораживает снег', () => {
    const watch = new FrameWatch();
    expect(run(watch, [33.3], MINUTE)).toBe('probe');
    expect(watch.push(5000)).toBe('resume');
  });

  it('полсекунды на кадр подряд — это не фон', () => {
    expect(run(new FrameWatch(), [500], 5000)).toBe('slow');
  });
});
