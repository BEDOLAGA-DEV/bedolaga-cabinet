// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { watchPageActivity } from './pageActivity';

const handlers = new Map<string, () => void>();

function openMiniApp(isActive: boolean) {
  const WebApp = {
    isActive,
    onEvent: (name: string, handler: () => void) => handlers.set(name, handler),
    offEvent: (name: string) => handlers.delete(name),
  };
  vi.stubGlobal('Telegram', { WebApp });
}

afterEach(() => {
  vi.unstubAllGlobals();
  handlers.clear();
});

it('Mini App, открытый свёрнутым, начинает без анимации и просыпается по событию', () => {
  openMiniApp(false);
  const onChange = vi.fn();
  const activity = watchPageActivity(onChange);
  expect(activity.active).toBe(false);

  handlers.get('activated')?.();
  expect(activity.active).toBe(true);
  expect(onChange).toHaveBeenLastCalledWith(true);

  handlers.get('deactivated')?.();
  expect(onChange).toHaveBeenLastCalledWith(false);
  activity.stop();
  expect(handlers.size).toBe(0);
});

it('в обычном браузере и в клиенте без isActive страница активна', () => {
  expect(watchPageActivity(() => {}).active).toBe(true);
  vi.stubGlobal('Telegram', { WebApp: {} });
  expect(watchPageActivity(() => {}).active).toBe(true);
});
