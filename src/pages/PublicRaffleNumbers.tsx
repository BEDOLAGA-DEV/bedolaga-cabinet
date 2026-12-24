import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { rafflesApi } from '@/api/raffles';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { getApiErrorCode, isRateLimitedError } from '@/utils/api-error';
import { formatDateTime, verifyNumbersHash } from '@/utils/raffle';

/**
 * Публичный список «эфирный номер → код билета» после розыгрыша. Открывается без входа:
 * участник находит свой код и сверяет контрольную сумму со значением, показанным в эфире.
 */
export default function PublicRaffleNumbers() {
  const { t, i18n } = useTranslation();
  const id = Number(useParams().id);
  const lang = (i18n.language || 'ru').split('-')[0];
  const [query, setQuery] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['raffle-public-numbers', id, lang],
    queryFn: () => rafflesApi.getPublicNumbers(id, lang),
    enabled: Number.isFinite(id),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const { data: hashOk } = useQuery({
    queryKey: ['raffle-public-numbers-hash', id, data?.snapshot_hash, data?.total],
    queryFn: () => verifyNumbersHash(data?.items ?? [], data?.snapshot_hash),
    enabled: Boolean(data?.snapshot_hash),
    staleTime: Number.POSITIVE_INFINITY,
  });

  const items = useMemo(() => {
    const needle = query.trim().toUpperCase().replace(/\s+/g, '');
    if (!data || !needle) return data?.items ?? [];
    return data.items.filter(
      (item) =>
        item.public_code.toUpperCase().includes(needle) || String(item.live_number) === needle,
    );
  }, [data, query]);

  const errorCode = getApiErrorCode(error);
  const errorText = !Number.isFinite(id)
    ? t('raffle.publicNumbers.notPublished')
    : isRateLimitedError(error)
      ? t('raffle.errors.rate_limited')
      : errorCode === 'numbers_not_published' || errorCode === 'raffles_disabled'
        ? t('raffle.publicNumbers.notPublished')
        : error
          ? t('raffle.publicNumbers.loadFailed')
          : null;

  return (
    <div className="min-h-viewport bg-dark-950 px-4 py-8 sm:py-12">
      <div className="fixed right-4 top-4 z-50">
        <LanguageSwitcher />
      </div>

      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div className="space-y-1 pe-16">
          <p className="text-sm text-dark-400">{t('raffle.publicNumbers.kicker')}</p>
          <h1 className="text-2xl font-bold text-dark-50 sm:text-3xl">
            {data?.title ?? t('raffle.publicNumbers.title')}
          </h1>
          {data && (
            <p className="text-sm text-dark-400">
              {t('raffle.drawAt', { date: formatDateTime(data.draw_at, i18n.language) })}
            </p>
          )}
        </div>

        {isLoading && (
          <SkeletonGroup className="space-y-3">
            <Skeleton variant="card" className="h-24" />
            <Skeleton variant="card" count={4} className="h-12" />
          </SkeletonGroup>
        )}

        {errorText && (
          <div role="alert" className="bento-card space-y-3">
            <p className="text-dark-300">{errorText}</p>
            {error && !isRateLimitedError(error) && errorCode !== 'numbers_not_published' && (
              <button type="button" className="btn-secondary" onClick={() => refetch()}>
                {t('common.retry')}
              </button>
            )}
          </div>
        )}

        {data && (
          <>
            <section className="bento-card space-y-2">
              <p className="text-sm text-dark-200">
                {t('raffle.snapshotEntries', { count: data.total })}
              </p>
              {data.snapshot_hash && (
                <code className="block break-all text-xs text-dark-400">{data.snapshot_hash}</code>
              )}
              {hashOk === true && (
                <p role="status" className="text-xs text-success-400">
                  {t('raffle.publicNumbers.hashOk')}
                </p>
              )}
              {hashOk === false && (
                <p role="alert" className="text-xs text-error-400">
                  {t('raffle.publicNumbers.hashMismatch')}
                </p>
              )}
              <p className="text-xs text-dark-500">{t('raffle.publicNumbers.hashHint')}</p>
            </section>

            <section className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-sm text-dark-200">
                  {t('raffle.publicNumbers.search')}
                </span>
                <input
                  className="input"
                  value={query}
                  maxLength={32}
                  placeholder="K7QM-2XAB"
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>

              {items.length === 0 ? (
                <p className="rounded-2xl bg-dark-800/50 p-4 text-sm text-dark-400">
                  {t('raffle.publicNumbers.empty')}
                </p>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-dark-700">
                  <table className="w-full text-sm">
                    <thead className="bg-dark-800/60 text-dark-400">
                      <tr>
                        <th className="px-4 py-2 text-start font-medium">
                          {t('raffle.publicNumbers.number')}
                        </th>
                        <th className="px-4 py-2 text-start font-medium">
                          {t('raffle.publicNumbers.code')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.live_number} className="border-t border-dark-800">
                          <td className="px-4 py-2 font-semibold tabular-nums text-dark-50">
                            {item.live_number}
                          </td>
                          <td className="px-4 py-2">
                            <span
                              className={
                                item.excluded
                                  ? 'font-mono text-dark-500 line-through'
                                  : 'font-mono text-dark-200'
                              }
                            >
                              {item.public_code}
                            </span>
                            {item.excluded && (
                              <span className="ms-2 text-xs text-dark-400">
                                {t('raffle.publicNumbers.excluded')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
