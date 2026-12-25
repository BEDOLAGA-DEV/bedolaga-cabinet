// Доступ к стенду E2E бота: секреты стенда, API кабинета, вход без формы и сбор ошибок консоли.
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type APIRequestContext, type Page, request, test } from '@playwright/test';

export interface StandFile {
  urls: Record<'bot' | 'cabinet' | 'panel', string>;
  secrets: Record<string, string>;
  admin_telegram_id: number;
}

export interface Session {
  userId: number;
  accessToken: string;
  refreshToken: string;
  email?: string;
  password?: string;
}

export function loadStand(): StandFile | null {
  const file = process.env.E2E_STAND_FILE;
  if (!file) return null;
  return JSON.parse(readFileSync(file, 'utf-8')) as StandFile;
}

export function requireStand(): StandFile {
  const stand = loadStand();
  test.skip(!stand, 'Стенд E2E не поднят: запускайте через `make e2e` в репозитории бота');
  return stand as StandFile;
}

let ipCounter = 0;

/** Свой «клиентский» IP на пользователя: rate limit кабинета считается по IP. */
export function uniqueIp(): string {
  ipCounter += 1;
  const n = (Date.now() % 50_000) + ipCounter;
  return `10.199.${Math.floor(n / 256) % 256}.${(n % 254) + 1}`;
}

export async function api(stand: StandFile, ip = uniqueIp()): Promise<APIRequestContext> {
  return request.newContext({
    baseURL: `${stand.urls.bot}/cabinet/`,
    extraHTTPHeaders: { 'X-Forwarded-For': ip },
  });
}

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T> {
  if (!response.ok()) {
    throw new Error(`${response.url()} → ${response.status()}: ${await response.text()}`);
  }
  return (await response.json()) as T;
}

interface AuthResponse {
  access_token: string;
  refresh_token: string;
  user: { id: number };
}

export async function registerEmailUser(stand: StandFile): Promise<Session> {
  const ctx = await api(stand);
  const email = `ui-${randomUUID().slice(0, 12)}@example.com`;
  const password = randomBytes(9).toString('base64url');
  await json(
    await ctx.post('auth/email/register/standalone', {
      data: { email, password, first_name: 'UI', language: 'en' },
    }),
  );
  const auth = await json<AuthResponse>(
    await ctx.post('auth/email/login', { data: { email, password } }),
  );
  await ctx.dispose();
  return {
    userId: auth.user.id,
    accessToken: auth.access_token,
    refreshToken: auth.refresh_token,
    email,
    password,
  };
}

/** initData Mini App, подписанная тестовым токеном бота — так вход делает Telegram. */
export function telegramInitData(stand: StandFile, telegramId: number): string {
  const fields: Record<string, string> = {
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: `AAE${randomBytes(8).toString('hex')}`,
    user: JSON.stringify({ id: telegramId, first_name: 'UI Admin', language_code: 'en' }),
  };
  const checkString = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(stand.secrets.bot_token).digest();
  const hash = createHmac('sha256', secret).update(checkString).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

export async function loginAdmin(stand: StandFile): Promise<Session> {
  const ctx = await api(stand);
  const auth = await json<AuthResponse>(
    await ctx.post('auth/telegram', {
      data: { init_data: telegramInitData(stand, stand.admin_telegram_id) },
    }),
  );
  await ctx.dispose();
  return { userId: auth.user.id, accessToken: auth.access_token, refreshToken: auth.refresh_token };
}

/** Админская корректировка баланса — деньги на тестового пользователя без провайдера. */
export async function fund(stand: StandFile, userId: number, amountKopeks: number): Promise<void> {
  const admin = await loginAdmin(stand);
  const ctx = await api(stand);
  await json(
    await ctx.post(`admin/users/${userId}/balance`, {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
      data: {
        amount_kopeks: amountKopeks,
        description: 'ui e2e funding',
        create_transaction: true,
      },
    }),
  );
  await ctx.dispose();
}

export async function authed<T>(stand: StandFile, session: Session, path: string): Promise<T> {
  const ctx = await api(stand);
  const result = await json<T>(
    await ctx.get(path, { headers: { Authorization: `Bearer ${session.accessToken}` } }),
  );
  await ctx.dispose();
  return result;
}

/** Готовит браузер: язык, без онбординга, без внешних запросов (стенд офлайн). */
export async function preparePage(page: Page, session?: Session): Promise<void> {
  await page.route(
    /(fonts\.googleapis\.com|fonts\.gstatic\.com|open\.er-api\.com|telegram\.org|mc\.yandex\.ru|googletagmanager\.com)/,
    (route) => route.abort(),
  );
  await page.addInitScript(
    ([access, refresh]) => {
      localStorage.setItem('cabinet_language', 'en');
      localStorage.setItem('onboarding_completed', 'true');
      if (refresh && !localStorage.getItem('refresh_token')) {
        localStorage.setItem('refresh_token', refresh);
      }
      if (access && !sessionStorage.getItem('access_token')) {
        sessionStorage.setItem('access_token', access);
      }
    },
    [session?.accessToken ?? '', session?.refreshToken ?? ''],
  );
}

const IGNORED_CONSOLE = [
  // Внешние ресурсы заблокированы намеренно (стенд без интернета).
  /net::ERR_FAILED/,
  /net::ERR_INTERNET_DISCONNECTED/,
  /fonts\.googleapis|fonts\.gstatic|open\.er-api|telegram\.org/,
];

/** Собирает ошибки страницы: console.error, необработанные исключения, 5xx от API. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    const location = message.location()?.url ?? '';
    if (IGNORED_CONSOLE.some((re) => re.test(text) || re.test(location))) return;
    // Брендинг (favicon/manifest) на чистом стенде не настроен — 404 ожидаем.
    if (/Failed to load resource.*404/.test(text) && /branding/.test(location)) return;
    errors.push(`console: ${text} @ ${location}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.url().includes('/api/') && response.status() >= 500) {
      errors.push(`http ${response.status()}: ${response.url()}`);
    }
  });
  return errors;
}
