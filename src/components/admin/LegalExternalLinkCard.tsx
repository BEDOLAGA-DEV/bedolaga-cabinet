import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_LEGAL_URLS,
  legalLinksApi,
  refreshLegalLinks,
  type LegalLinkDoc,
  type LegalLinkItem,
} from '../../api/legalLinks';
import { getLocalizedApiErrorMessage } from '../../utils/api-error-display';
import { useHapticFeedback } from '../../platform/hooks/useHaptic';
import { Toggle } from './Toggle';

const ADMIN_QUERY_KEY = ['admin', 'legal-pages', 'links'] as const;

export function isValidLegalUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.host);
  } catch {
    return false;
  }
}

function extractErrorDetail(err: unknown): string | null {
  const error = err as { response?: { data?: { detail?: unknown } } };
  const detail = error.response?.data?.detail;
  return typeof detail === 'string' ? detail : null;
}

/**
 * «Открывать по ссылке» для системной страницы: когда включено, бот и кабинет
 * не показывают текст из редактора ниже, а ведут на указанный адрес.
 */
export function LegalExternalLinkCard({ doc }: { doc: LegalLinkDoc }) {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useQuery({
    queryKey: ADMIN_QUERY_KEY,
    queryFn: legalLinksApi.getAdmin,
  });

  // Не загрузилось — не даём сохранять: пустая форма затёрла бы настроенную ссылку.
  if (isError) {
    return (
      <div
        className="rounded-xl border border-dark-700 bg-dark-800/50 p-4 text-sm text-error-400"
        role="alert"
      >
        {t(
          'admin.legalPages.externalLink.loadError',
          'Не удалось загрузить настройки ссылки. Обновите страницу.',
        )}
      </div>
    );
  }

  const saved: LegalLinkItem = data?.[doc] ?? { enabled: false, url: '' };
  // Форма пересоздаётся, когда данные загрузились, — поля берут сохранённое значение.
  return (
    <LegalExternalLinkForm
      key={`${doc}:${isLoading}`}
      doc={doc}
      saved={saved}
      isLoading={isLoading}
    />
  );
}

function LegalExternalLinkForm({
  doc,
  saved,
  isLoading,
}: {
  doc: LegalLinkDoc;
  saved: LegalLinkItem;
  isLoading: boolean;
}) {
  const { t } = useTranslation();
  const haptic = useHapticFeedback();
  const queryClient = useQueryClient();

  const [enabled, setEnabled] = useState(saved.enabled);
  const [url, setUrl] = useState(saved.url);
  const [error, setError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const savedEnabled = saved.enabled;
  const savedUrl = saved.url;

  const trimmed = url.trim();
  const isDirty = enabled !== savedEnabled || trimmed !== savedUrl;
  const localError =
    trimmed && !isValidLegalUrl(trimmed)
      ? t(
          'admin.legalPages.externalLink.invalid',
          'Ссылка должна начинаться с http:// или https://',
        )
      : enabled && !trimmed
        ? t('admin.legalPages.externalLink.required', 'Чтобы включить ссылку, укажите адрес')
        : null;

  const mutation = useMutation({
    mutationFn: () => legalLinksApi.update(doc, { enabled, url: trimmed }),
    onSuccess: (result) => {
      haptic.success();
      setError(null);
      setSavedOk(true);
      // Сразу кладём ответ в кэш: кнопка гаснет и «Сохранено» видно без ожидания перезапроса.
      queryClient.setQueryData<Record<LegalLinkDoc, LegalLinkItem>>(ADMIN_QUERY_KEY, (old) =>
        old ? { ...old, [doc]: result } : old,
      );
      setUrl(result.url);
      void refreshLegalLinks();
    },
    onError: (err) => {
      haptic.error();
      setSavedOk(false);
      setError(
        getLocalizedApiErrorMessage(
          err,
          extractErrorDetail(err) ?? t('admin.legalPages.saveError'),
          t,
        ),
      );
    },
  });

  const inputId = `legal-link-${doc}`;

  return (
    <div className="space-y-3 rounded-xl border border-dark-700 bg-dark-800/50 p-4">
      <div className="flex items-start gap-3">
        <Toggle
          checked={enabled}
          disabled={isLoading}
          onChange={() => {
            setSavedOk(false);
            setEnabled((prev) => !prev);
          }}
          aria-label={t('admin.legalPages.externalLink.toggle', 'Открывать по ссылке')}
        />
        <div className="min-w-0">
          <p className="text-sm font-medium text-dark-100">
            {t('admin.legalPages.externalLink.toggle', 'Открывать по ссылке')}
          </p>
          <p className="mt-0.5 text-xs text-dark-400">
            {t(
              'admin.legalPages.externalLink.hint',
              'Когда включено, бот и кабинет не показывают текст ниже, а ведут на эту ссылку.',
            )}
          </p>
        </div>
      </div>
      <div>
        <label htmlFor={inputId} className="label">
          {t('admin.legalPages.externalLink.url', 'Адрес документа')}
        </label>
        <input
          id={inputId}
          type="url"
          inputMode="url"
          value={url}
          disabled={isLoading}
          onChange={(e) => {
            setSavedOk(false);
            setError(null);
            setUrl(e.target.value);
          }}
          placeholder={DEFAULT_LEGAL_URLS[doc] ?? 'https://berlin-connection.ru/docs/'}
          className="input w-full text-base sm:text-sm"
        />
        {(error ?? (isDirty ? localError : null)) && (
          <p className="mt-1.5 text-sm text-error-400">{error ?? localError}</p>
        )}
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={isLoading || !isDirty || Boolean(localError) || mutation.isPending}
          className="min-h-[44px] rounded-lg bg-accent-500 px-6 py-2.5 text-sm font-medium text-on-accent transition-colors hover:bg-accent-600 disabled:opacity-50"
        >
          {mutation.isPending ? t('admin.legalPages.saving') : t('admin.legalPages.save')}
        </button>
        {savedOk && !isDirty && (
          <span className="text-sm text-dark-400" role="status">
            {t('admin.legalPages.externalLink.saved', 'Сохранено')}
          </span>
        )}
        {trimmed && isValidLegalUrl(trimmed) && (
          <a
            href={trimmed}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-accent-400 hover:text-accent-300"
          >
            {t('admin.legalPages.externalLink.open', 'Открыть')} ↗
          </a>
        )}
      </div>
    </div>
  );
}
