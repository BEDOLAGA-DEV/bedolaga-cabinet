import { QueryClient, useQuery } from '@tanstack/react-query';
import apiClient from './client';

// Внешние ссылки вместо системных страниц (оферта, политика, автоплатежи, правила).
// Включённая ссылка заменяет текст из базы и в кабинете, и в боте.
// Отдельный файл, чтобы не трогать приходящие из upstream info.ts и adminLegalPages.ts.

export type LegalLinkDoc = 'public_offer' | 'privacy_policy' | 'recurrent_payments' | 'rules';

export type PublicLegalLinks = Partial<Record<LegalLinkDoc, string | null>>;

export interface LegalLinkItem {
  enabled: boolean;
  url: string;
}

export const legalLinksApi = {
  getPublic: async (): Promise<PublicLegalLinks> => {
    const response = await apiClient.get<PublicLegalLinks>('/cabinet/info/legal-links');
    return response.data;
  },

  getAdmin: async (): Promise<Record<LegalLinkDoc, LegalLinkItem>> => {
    const response = await apiClient.get<Record<LegalLinkDoc, LegalLinkItem>>(
      '/cabinet/admin/legal-pages/links',
    );
    return response.data;
  },

  update: async (doc: LegalLinkDoc, data: LegalLinkItem): Promise<LegalLinkItem> => {
    const response = await apiClient.put<LegalLinkItem>(
      `/cabinet/admin/legal-pages/links/${doc}`,
      data,
    );
    return response.data;
  },
};

export const LEGAL_LINKS_QUERY_KEY = ['legal-links'] as const;

/**
 * Включённые ссылки документов. Пока не загрузились или запрос упал — пустой объект,
 * и места показа берут свой запасной вариант (текст из базы или адрес по умолчанию).
 */
// Отдельный клиент запросов: ссылки — необязательное дополнение, они не должны влиять на общий
// кэш и счётчики загрузки страниц и не должны падать там, где нет QueryClientProvider.
const legalLinksClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

/** Сбросить ссылки и перечитать при следующем показе — после сохранения в админке. */
export function refreshLegalLinks(): Promise<void> {
  return legalLinksClient.resetQueries({ queryKey: LEGAL_LINKS_QUERY_KEY });
}

export function useLegalLinks(): { links: PublicLegalLinks; isLoading: boolean } {
  const { data, isLoading } = useQuery(
    {
      queryKey: LEGAL_LINKS_QUERY_KEY,
      queryFn: legalLinksApi.getPublic,
      staleTime: 5 * 60 * 1000,
    },
    legalLinksClient,
  );
  return { links: data ?? {}, isLoading };
}

// Куда вести, если в админке ссылка не включена: документы на сайте.
export const DEFAULT_LEGAL_URLS: Record<LegalLinkDoc, string | null> = {
  public_offer: 'https://berlin-connection.ru/docs/#agreement',
  privacy_policy: 'https://berlin-connection.ru/docs/#policy',
  recurrent_payments: 'https://berlin-connection.ru/docs/#recurrent',
  rules: null,
};

export function legalHref(links: PublicLegalLinks, doc: LegalLinkDoc): string | null {
  return links[doc] || DEFAULT_LEGAL_URLS[doc];
}
