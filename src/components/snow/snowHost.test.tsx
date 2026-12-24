// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getSnowEnabled: vi.fn(),
  updateSnowEnabled: vi.fn(),
  getAnimationConfig: vi.fn(),
}));
vi.mock('@/api/branding', () => ({ brandingApi: api }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('./SnowLayer', () => ({
  default: ({ falling }: { falling: boolean }) => (
    <div data-testid="snow" data-falling={String(falling)} />
  ),
}));

import { SnowToggle } from '@/components/admin/SnowToggle';
import { useBackgroundConsumer } from '@/components/backgrounds/BackgroundHost';
import { SnowHost } from './SnowHost';

const motion = { reduced: false, listeners: new Set<() => void>() };

function setReducedMotion(reduced: boolean) {
  motion.reduced = reduced;
  for (const notify of motion.listeners) notify();
}

function Shell() {
  useBackgroundConsumer();
  return null;
}

function show({ shell = true } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SnowHost />
      {shell && <Shell />}
      <SnowToggle />
    </QueryClientProvider>,
  );
}

const toggle = () => screen.getByRole('switch', { name: 'admin.backgrounds.snow' });
/** Дать запросам и ленивому импорту завершиться, прежде чем утверждать «снега нет». */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

beforeEach(() => {
  motion.reduced = false;
  motion.listeners.clear();
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return motion.reduced;
    },
    addEventListener: (_: string, notify: () => void) => motion.listeners.add(notify),
    removeEventListener: (_: string, notify: () => void) => motion.listeners.delete(notify),
  }));
  api.getSnowEnabled.mockReset().mockResolvedValue({ enabled: true });
  api.updateSnowEnabled.mockReset();
  api.getAnimationConfig
    .mockReset()
    .mockResolvedValue({ enabled: true, type: 'aurora', settings: {}, opacity: 1, blur: 0 });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('по умолчанию снега нет', async () => {
  api.getSnowEnabled.mockResolvedValue({ enabled: false });
  show();
  await settle();
  expect(screen.queryByTestId('snow')).toBeNull();
  expect(toggle().getAttribute('aria-checked')).toBe('false');
});

it('включённый снег идёт на страницах с фоном', async () => {
  show();
  expect((await screen.findByTestId('snow')).dataset.falling).toBe('true');
});

it('на страницах без фона снега нет', async () => {
  show({ shell: false });
  await settle();
  expect(screen.queryByTestId('snow')).toBeNull();
});

it('«меньше движения» убирает слой, в том числе на ходу', async () => {
  show();
  await screen.findByTestId('snow');
  act(() => setReducedMotion(true));
  expect(screen.queryByTestId('snow')).toBeNull();
});

it('при фоне «снегопад» второй снегопад не начинается, сугробы остаются', async () => {
  api.getAnimationConfig.mockResolvedValue({
    enabled: true,
    type: 'snowfall',
    settings: {},
    opacity: 1,
    blur: 0,
  });
  show();
  await waitFor(() => expect(screen.getByTestId('snow').dataset.falling).toBe('false'));
});

it('переключатель сохраняет значение и сразу включает и выключает снег', async () => {
  api.getSnowEnabled.mockResolvedValue({ enabled: false });
  api.updateSnowEnabled.mockImplementation((enabled: boolean) => Promise.resolve({ enabled }));
  show();
  await settle();

  fireEvent.click(toggle());
  await screen.findByTestId('snow');
  expect(api.updateSnowEnabled.mock.calls[0][0]).toBe(true);
  expect(toggle().getAttribute('aria-checked')).toBe('true');

  fireEvent.click(toggle());
  await waitFor(() => expect(screen.queryByTestId('snow')).toBeNull());
  expect(api.updateSnowEnabled.mock.calls[1][0]).toBe(false);
});

it('ошибка сохранения видна, переключатель не врёт', async () => {
  api.getSnowEnabled.mockResolvedValue({ enabled: false });
  api.updateSnowEnabled.mockRejectedValue(new Error('403'));
  show();
  await settle();
  fireEvent.click(toggle());
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(toggle().getAttribute('aria-checked')).toBe('false');
});

it('настоящий слой без нужных API браузера ничего не рисует и не падает', async () => {
  const { default: RealLayer } = await vi.importActual<typeof import('./SnowLayer')>('./SnowLayer');
  render(<RealLayer falling />);
  expect(document.querySelector('[data-snow-layer]')).toBeNull();
});
