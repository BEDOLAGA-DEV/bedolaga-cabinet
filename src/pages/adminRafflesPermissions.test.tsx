// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PermissionRoute } from '@/components/auth/PermissionRoute';
import { ExportButtons } from '@/components/raffles/admin/ExportButtons';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { PlatformProvider } from '@/platform/PlatformProvider';
import { useAuthStore } from '@/store/auth';
import { usePermissionStore } from '@/store/permissions';

const { api } = vi.hoisted(() => ({ api: { list: vi.fn() } }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ru' } }),
}));
vi.mock('@/api/raffles', () => ({ adminRafflesApi: api }));
vi.mock('@/components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="layout">{children}</div>
  ),
}));

import AdminRaffles from './AdminRaffles';

function setPermissions(permissions: string[]) {
  usePermissionStore.setState({ permissions, roleLevel: 10, isLoaded: true });
}

function wrap(node: React.ReactNode, path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <PlatformProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>
      </QueryClientProvider>
    </PlatformProvider>,
  );
}

describe('права розыгрышей в админке', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('только raffle:read — нет «Создать», эфира и выгрузки', async () => {
    setPermissions(['raffle:read']);
    api.list.mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
    wrap(<AdminRaffles />);
    expect(await screen.findByText('admin.raffles.empty')).toBeTruthy();
    expect(screen.queryByText('admin.raffles.createShort')).toBeNull();

    cleanup();
    wrap(<RaffleAdminHeader raffleId={3} title="R" status="frozen" />);
    expect(screen.queryByText('admin.raffles.openLive')).toBeNull();

    cleanup();
    wrap(<ExportButtons raffleId={3} />);
    expect(screen.queryByLabelText('admin.raffles.export.csv')).toBeNull();
    expect(screen.queryByLabelText('admin.raffles.export.xlsx')).toBeNull();
  });

  it('raffle:edit, raffle:draw и raffle:pii открывают свои действия', async () => {
    setPermissions(['raffle:read', 'raffle:edit', 'raffle:draw', 'raffle:pii']);
    api.list.mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
    wrap(<AdminRaffles />);
    expect(await screen.findByText('admin.raffles.createShort')).toBeTruthy();

    cleanup();
    wrap(<RaffleAdminHeader raffleId={3} title="R" status="frozen" />);
    const live = screen.getByText('admin.raffles.openLive').closest('a');
    expect(live?.getAttribute('href')).toBe('/admin/raffles/3/live');
    expect(live?.getAttribute('target')).toBe('_blank');

    cleanup();
    wrap(<ExportButtons raffleId={3} />);
    // По кнопке CSV и XLSX на каждый вид выгрузки.
    expect(screen.getAllByLabelText('admin.raffles.export.csv')).toHaveLength(4);
    expect(screen.getAllByLabelText('admin.raffles.export.xlsx')).toHaveLength(4);
  });

  it('PermissionRoute без layout не рисует админское меню', () => {
    useAuthStore.setState({ isAuthenticated: true, isLoading: false, isAdmin: true });
    setPermissions(['raffle:read', 'raffle:draw']);
    wrap(
      <Routes>
        <Route
          path="/live"
          element={
            <PermissionRoute permission="raffle:draw" withLayout={false}>
              <span>live-panel</span>
            </PermissionRoute>
          }
        />
      </Routes>,
      '/live',
    );
    expect(screen.getByText('live-panel')).toBeTruthy();
    expect(screen.queryByTestId('layout')).toBeNull();

    cleanup();
    wrap(
      <Routes>
        <Route
          path="/admin/raffles"
          element={
            <PermissionRoute permission="raffle:read">
              <span>list</span>
            </PermissionRoute>
          }
        />
      </Routes>,
      '/admin/raffles',
    );
    expect(screen.getByTestId('layout')).toBeTruthy();
  });

  it('маршруты розыгрышей закрыты правами бэкенда, эфир — без layout', () => {
    const app = readFileSync(resolve(__dirname, '../App.tsx'), 'utf8');
    const guard = (path: string) => {
      const at = app.indexOf(`path="${path}"`);
      expect(at, path).toBeGreaterThan(-1);
      return app.slice(at, at + 300).match(/<PermissionRoute[^>]*>/)?.[0] ?? '';
    };
    expect(guard('/admin/raffles')).toContain('permission="raffle:read"');
    expect(guard('/admin/raffles/:id/participants')).toContain('permission="raffle:read"');
    expect(guard('/admin/raffles/:id/live')).toContain('permission="raffle:draw"');
    expect(guard('/admin/raffles/:id/live')).toContain('withLayout={false}');
    const contacts = guard('/admin/raffles/:id/live/contacts/:lookupId');
    expect(contacts).toContain("'raffle:draw', 'raffle:pii'");
    expect(contacts).toContain('requireAll');
    expect(contacts).toContain('withLayout={false}');
    const profile = guard('/admin/raffles/:id/live/profile/:lookupId');
    expect(profile).toContain("'raffle:pii', 'users:read'");
    expect(profile).toContain('requireAll');
  });
});
