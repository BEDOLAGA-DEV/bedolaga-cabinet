// UI-смоук кабинета на стенде E2E: вход, страницы пользователя, покупка тарифа, админка.
import { expect, type Page, test } from '@playwright/test';
import {
  authed,
  fund,
  loginAdmin,
  preparePage,
  registerEmailUser,
  requireStand,
  type Session,
  watchErrors,
} from './support/stand';

const USER_PAGES = [
  '/',
  '/subscriptions',
  '/subscription/purchase',
  '/balance',
  '/balance/top-up',
  '/referral',
  '/raffles',
  '/profile',
  '/support',
];

const ADMIN_PAGES = [
  '/admin',
  '/admin/dashboard',
  '/admin/users',
  '/admin/tariffs',
  '/admin/promocodes',
  '/admin/payments',
  '/admin/payment-methods',
  '/admin/raffles',
  '/admin/servers',
  '/admin/remnawave',
  '/admin/traffic-usage',
  '/admin/sales-stats',
  '/admin/settings',
  '/admin/roles',
  '/admin/system-errors',
];

/** Элемент действительно доступен для клика: не обрезан свёрнутым блоком и не перекрыт. */
async function isHittable(page: Page, selector: string): Promise<boolean> {
  const target = page.locator(selector);
  if ((await target.count()) === 0) return false;
  await target.scrollIntoViewIfNeeded();
  return target.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return hit !== null && (hit === element || element.contains(hit));
  });
}

async function openWithoutErrors(page: Page, path: string, errors: string[]): Promise<void> {
  const before = errors.length;
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
  await expect(page.getByText('Failed to load this section')).toHaveCount(0);
  expect(errors.slice(before), `ошибки на ${path}`).toEqual([]);
}

test('вход по email через форму ведёт на главную', async ({ page }) => {
  const stand = requireStand();
  const user = await registerEmailUser(stand);
  const errors = watchErrors(page);
  await preparePage(page);

  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  // Форма email сворачиваемая; без виджета Telegram она уже раскрыта — раскрываем только если нет.
  if (!(await isHittable(page, '#email'))) {
    await page.getByRole('button', { name: 'Login with Email' }).click();
  }
  await expect.poll(() => isHittable(page, '#email')).toBe(true);
  await page.locator('#email').fill(user.email as string);
  await page.locator('#password').fill(user.password as string);
  await page.locator('form button[type="submit"]').click();

  await expect(page).not.toHaveURL(/\/login/);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('страницы пользователя открываются без ошибок', async ({ page }) => {
  const stand = requireStand();
  const user = await registerEmailUser(stand);
  const errors = watchErrors(page);
  await preparePage(page, user);
  for (const path of USER_PAGES) {
    await openWithoutErrors(page, path, errors);
    await expect(page).not.toHaveURL(/\/login/);
  }
});

test('покупка тарифа с баланса через интерфейс', async ({ page }) => {
  const stand = requireStand();
  const user: Session = await registerEmailUser(stand);
  await fund(stand, user.userId, 50_000);
  const errors = watchErrors(page);
  await preparePage(page, user);

  await page.goto('/subscription/purchase');
  const card = page
    .locator('div')
    .filter({ hasText: 'E2E Standard' })
    .filter({
      has: page.getByRole('button', { name: 'Purchase' }),
    });
  await card.last().getByRole('button', { name: 'Purchase' }).click();

  await expect(page.getByText('Select Period')).toBeVisible();
  await page
    .getByRole('button', { name: /30 days|1 month/i })
    .first()
    .click();
  const total = page.getByTestId('tariff-purchase-total');
  await expect(total).toBeVisible();
  const confirm = page.getByRole('button', { name: 'Purchase', exact: true }).last();
  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(page).toHaveURL(/\/subscriptions/, { timeout: 30_000 });
  const data = await authed<{ subscription?: { tariff_name?: string; is_active?: boolean } }>(
    stand,
    user,
    'subscription',
  );
  const sub = data.subscription ?? (data as { tariff_name?: string; is_active?: boolean });
  expect(sub.tariff_name).toBe('E2E Standard');
  expect(sub.is_active).toBe(true);
  const balance = await authed<{ balance_kopeks: number }>(stand, user, 'balance');
  expect(balance.balance_kopeks).toBe(50_000 - 10_000);
  expect(errors).toEqual([]);
});

test('разделы админки открываются без ошибок', async ({ page }) => {
  const stand = requireStand();
  const admin = await loginAdmin(stand);
  const errors = watchErrors(page);
  await preparePage(page, admin);
  for (const path of ADMIN_PAGES) {
    await openWithoutErrors(page, path, errors);
    await expect(page, `доступ к ${path}`).toHaveURL(new RegExp(`${path}$`));
  }
});
