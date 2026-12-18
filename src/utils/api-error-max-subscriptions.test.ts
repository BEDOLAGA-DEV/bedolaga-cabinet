import { AxiosError, AxiosHeaders } from 'axios';
import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '@/locales/en.json';
import fa from '@/locales/fa.json';
import ru from '@/locales/ru.json';
import zh from '@/locales/zh.json';
import { getLocalizedApiErrorMessage } from './api-error-display';

const locales = { ru, en, zh, fa };

function error(detail: unknown, status = 409) {
  const headers = new AxiosHeaders();
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    { headers },
    {},
    { status, statusText: '', headers, config: { headers }, data: { detail } },
  );
}

describe.each(Object.keys(locales) as (keyof typeof locales)[])(
  'max_subscriptions_reached in %s',
  (language) => {
    it('показывает лимит подписок для кода и для строки автопродления', async () => {
      const i18n = createInstance();
      await i18n.init({
        lng: language,
        fallbackLng: false,
        resources: { [language]: { translation: locales[language] } },
        interpolation: { escapeValue: false },
      });
      const expected = (locales[language] as { apiErrors: Record<string, unknown> }).apiErrors
        .maxSubscriptionsReached;
      expect(typeof expected).toBe('string');
      expect(
        getLocalizedApiErrorMessage(
          error({ code: 'max_subscriptions_reached', max: 3, message: 'raw' }),
          'fallback',
          i18n.t,
        ),
      ).toBe(expected);
      expect(
        getLocalizedApiErrorMessage(error('max_subscriptions_reached', 400), 'fallback', i18n.t),
      ).toBe(expected);
      // Активация подарка отдельной подпиской: текст GuestPurchaseError.
      expect(
        getLocalizedApiErrorMessage(
          error('Maximum number of subscriptions reached'),
          'fallback',
          i18n.t,
        ),
      ).toBe(expected);
    });
  },
);
