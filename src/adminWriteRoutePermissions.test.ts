/**
 * Create/edit pages must be guarded by the same permission the backend checks
 * when the form is submitted (`require_permission(...)` in app/cabinet/routes/admin_*.py);
 * otherwise a role with only `:read` opens the form and gets 403 on save.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const EXPECTED: Record<string, string> = {
  '/admin/tariffs/create': 'tariffs:create',
  '/admin/tariffs/:id/edit': 'tariffs:edit',
  '/admin/servers/:id/edit': 'servers:edit',
  // The form submits through POST /admin/broadcasts/send.
  '/admin/broadcasts/create': 'broadcasts:send',
  '/admin/promocodes/create': 'promocodes:create',
  '/admin/promocodes/:id/edit': 'promocodes:edit',
  '/admin/promo-groups/create': 'promo_groups:create',
  '/admin/promo-groups/:id/edit': 'promo_groups:edit',
  '/admin/campaigns/create': 'campaigns:create',
  '/admin/campaigns/:id/edit': 'campaigns:edit',
  // GET /admin/campaigns/{id}/stats and /chart-data
  '/admin/campaigns/:id/stats': 'campaigns:stats',
  // GET and PATCH /admin/partners/settings
  '/admin/partners/settings': 'partners:settings',
  // POST /admin/partners/applications/{id}/approve|reject
  '/admin/partners/applications/:id/review': 'partners:approve',
  '/admin/partners/:userId/commission': 'partners:edit',
  '/admin/partners/:userId/revoke': 'partners:revoke',
  '/admin/partners/:userId/campaigns/assign': 'partners:edit',
  '/admin/withdrawals/:id/reject': 'withdrawals:reject',
  '/admin/payment-methods/:methodId/edit': 'payment_methods:edit',
  '/admin/promo-offers/templates/:id/edit': 'promo_offers:edit',
  '/admin/promo-offers/send': 'promo_offers:send',
  '/admin/pinned-messages/create': 'pinned_messages:create',
  '/admin/pinned-messages/:id/edit': 'pinned_messages:edit',
  // POST /admin/raffles
  '/admin/raffles/create': 'raffle:edit',
};

function routePermission(src: string, path: string): string | null {
  const at = src.indexOf(`path="${path}"`);
  if (at < 0) return null;
  const m = /<PermissionRoute\s+permission="([^"]+)"/.exec(src.slice(at, at + 400));
  return m ? m[1] : null;
}

describe('admin create/edit route permissions', () => {
  const app = readFileSync(resolve(__dirname, 'App.tsx'), 'utf8');

  it('each route requires the permission of its save endpoint', () => {
    const actual = Object.fromEntries(
      Object.keys(EXPECTED).map((p) => [p, routePermission(app, p)]),
    );
    expect(actual).toEqual(EXPECTED);
  });
});
