import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type LiveLookup } from '@/api/raffles';
import { EyeIcon, SearchIcon, TrophyIcon, UserIcon, XIcon } from '@/components/icons';
import {
  CONTACTS_WINDOW_NAME,
  openLiveChannel,
  type LiveChannelMessage,
} from '@/components/raffles/admin/liveChannel';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useWebSocket, type WSMessage } from '@/hooks/useWebSocket';
import { cn } from '@/lib/utils';
import { usePermissionStore } from '@/store/permissions';
import { getApiErrorCode } from '@/utils/api-error';
import { NEW_NUMBER_CODES, raffleErrorMessage } from '@/utils/raffle';

/** Сетка номеров рисуется целиком до этого размера, дальше — только диапазон. */
const MAX_GRID = 3000;

type Notice = { tone: 'error' | 'warning' | 'success'; text: string };

/**
 * Эфирная панель розыгрыша — отдельная вкладка без админского layout, её
 * показывают зрителям. Здесь только номера: ни ПДн, ни сумм, ни меню.
 */
export default function AdminRaffleLive() {
  const { t } = useTranslation();
  const id = Number(useParams().id);
  const queryClient = useQueryClient();
  const hasAll = usePermissionStore((s) => s.hasAllPermissions);
  const canContacts = hasAll('raffle:draw', 'raffle:pii');
  const canProfile = hasAll('raffle:pii', 'users:read');

  const [input, setInput] = useState('');
  const [lookup, setLookup] = useState<LiveLookup | null>(null);
  const [prizeId, setPrizeId] = useState<number | ''>('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [contactsOpen, setContactsOpen] = useState(false);
  const contactsWindow = useRef<Window | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    channel.current = openLiveChannel(id);
    return () => {
      channel.current?.close();
      channel.current = null;
    };
  }, [id]);

  const {
    data: live,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['admin-raffle-live', id],
    queryFn: () => adminRafflesApi.live(id),
    refetchInterval: 15000,
    enabled: Number.isFinite(id),
  });

  useWebSocket({
    onMessage: (message: WSMessage) => {
      const data = message as unknown as { type?: string; raffle_id?: number };
      if (
        typeof data.type === 'string' &&
        data.type.startsWith('raffle.') &&
        data.raffle_id === id
      ) {
        queryClient.invalidateQueries({ queryKey: ['admin-raffle-live', id] });
      }
    },
  });

  useEffect(() => {
    document.title = live?.title ?? document.title;
  }, [live?.title]);

  /** Контакты скрыты по умолчанию и после каждого нового поиска. */
  const hideContacts = useCallback(() => {
    const message: LiveChannelMessage = { type: 'hide' };
    channel.current?.postMessage(message);
    try {
      contactsWindow.current?.close();
    } catch {
      // окно уже закрыто
    }
    contactsWindow.current = null;
    setContactsOpen(false);
  }, []);

  useEffect(() => hideContacts, [hideContacts]);

  const search = useMutation({
    mutationFn: (value: string) => adminRafflesApi.lookup(id, value),
    onSuccess: (result) => {
      setLookup(result);
      if (result.result !== 'found') {
        setNotice({
          tone: 'warning',
          text: t(`admin.raffles.live.result.${result.result}`, {
            number: result.input_normalized ?? '',
          }),
        });
      }
    },
    onError: (err) => setNotice({ tone: 'error', text: raffleErrorMessage(err, t) }),
  });

  const fix = useMutation({
    mutationFn: ({ lookupId, prize }: { lookupId: number; prize: number }) =>
      adminRafflesApi.fixWinner(id, lookupId, prize),
    onSuccess: (winner) => {
      setNotice({
        tone: 'success',
        text: t('admin.raffles.live.fixed', { number: winner.live_number }),
      });
      setPrizeId('');
      queryClient.invalidateQueries({ queryKey: ['admin-raffle-live', id] });
    },
    onError: (err) => {
      const code = getApiErrorCode(err);
      if (code && NEW_NUMBER_CODES.has(code)) {
        // Повторный выигрыш, выбывший номер и т. п.: победителя не записываем,
        // ведущему нужно новое число.
        hideContacts();
        setLookup(null);
        setPrizeId('');
        setNotice({ tone: 'warning', text: t(`admin.raffles.live.fixError.${code}`) });
        return;
      }
      setNotice({ tone: 'error', text: raffleErrorMessage(err, t) });
      if (code === 'slot_taken' || code === 'no_free_slot') {
        queryClient.invalidateQueries({ queryKey: ['admin-raffle-live', id] });
      }
    },
  });

  const freePrizes = useMemo(
    () => (live?.prizes ?? []).filter((p) => p.slots.some((s) => s.winner_id == null)),
    [live],
  );
  const wonNumbers = useMemo(
    () =>
      new Set(
        (live?.prizes ?? []).flatMap((p) =>
          p.slots
            .filter((s) => s.winner_id != null && s.live_number != null)
            .map((s) => s.live_number as number),
        ),
      ),
    [live],
  );
  const excluded = useMemo(() => new Set(live?.excluded_numbers ?? []), [live]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-dark-950 p-6">
        <SkeletonGroup className="mx-auto max-w-5xl space-y-4">
          <Skeleton className="h-10 w-80" />
          <Skeleton variant="card" className="h-64" />
        </SkeletonGroup>
      </div>
    );
  }
  if (isError || !live) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-dark-950 p-6">
        <div role="alert" className="space-y-3 text-center">
          <p className="text-error-400">{t('admin.raffles.live.loadFailed')}</p>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            {t('common.retry')}
          </button>
        </div>
      </div>
    );
  }

  const frozen = live.status === 'frozen';
  const card = lookup?.result === 'found' ? lookup.card : null;
  const noEntries = live.total_entries === 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = input.trim();
    if (!value || !frozen) return;
    hideContacts();
    setLookup(null);
    setPrizeId('');
    setNotice(null);
    search.mutate(value);
  };

  const showContacts = () => {
    if (!lookup) return;
    hideContacts();
    const url = `/admin/raffles/${id}/live/contacts/${lookup.lookup_id}`;
    // Нужна ссылка на окно, чтобы закрыть его при новом поиске; панель — для браузера компьютера.
    // biome-ignore lint: same-origin admin popup, handle is required to close it
    contactsWindow.current = window.open(url, CONTACTS_WINDOW_NAME, 'popup,width=520,height=720');
    setContactsOpen(true);
  };

  const openProfile = () => {
    if (!lookup) return;
    // Промежуточный маршрут: id пользователя не попадает в DOM эфирной вкладки.
    // biome-ignore lint: same-origin admin tab with the cabinet session, not an external link
    window.open(`/admin/raffles/${id}/live/profile/${lookup.lookup_id}`, '_blank', 'noopener');
  };

  return (
    <div className="min-h-screen bg-dark-950 px-4 py-6 text-dark-100 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="space-y-2 text-center">
          <h1 className="text-3xl font-bold text-dark-50 sm:text-4xl">{live.title}</h1>
          <div className="flex flex-wrap justify-center gap-4 text-lg text-dark-200">
            <span>{t('admin.raffles.live.total', { count: live.total_entries })}</span>
            <span>
              {noEntries
                ? t('admin.raffles.live.noEntries')
                : t('admin.raffles.live.range', { min: live.range.min, max: live.range.max })}
            </span>
          </div>
        </header>

        {!frozen && (
          <p
            role="alert"
            className="rounded-2xl bg-warning-500/10 p-4 text-center text-warning-400"
          >
            {t('admin.raffles.live.notFrozen')}
          </p>
        )}

        <form onSubmit={submit} className="mx-auto flex max-w-xl gap-2">
          <input
            className="input text-center text-2xl font-bold tabular-nums"
            value={input}
            maxLength={64}
            inputMode="numeric"
            autoComplete="off"
            aria-label={t('admin.raffles.live.inputLabel')}
            placeholder={t('admin.raffles.live.inputPlaceholder')}
            disabled={!frozen}
            onChange={(e) => setInput(e.target.value)}
          />
          <button
            type="submit"
            className="btn-primary whitespace-nowrap"
            disabled={!frozen || search.isPending}
          >
            <SearchIcon className="h-5 w-5" /> {t('admin.raffles.live.find')}
          </button>
        </form>

        {notice && (
          <p
            role={notice.tone === 'success' ? 'status' : 'alert'}
            className={cn(
              'mx-auto max-w-xl rounded-2xl p-4 text-center text-lg',
              notice.tone === 'success' && 'bg-success-500/10 text-success-400',
              notice.tone === 'warning' && 'bg-warning-500/10 text-warning-400',
              notice.tone === 'error' && 'bg-error-500/10 text-error-400',
            )}
          >
            {notice.text}
          </p>
        )}

        {card && lookup && (
          <section
            aria-label={t('admin.raffles.live.winnerCard')}
            className="bento-card mx-auto max-w-xl space-y-4 text-center"
          >
            <TrophyIcon className="mx-auto h-10 w-10 text-accent-400" />
            <div className="text-6xl font-black tabular-nums text-dark-50">{card.live_number}</div>
            <div className="font-mono text-sm text-dark-400">{card.public_code}</div>
            <div className="flex flex-wrap justify-center gap-2">
              {canContacts &&
                (contactsOpen ? (
                  <button type="button" className="btn-secondary" onClick={hideContacts}>
                    <XIcon className="h-4 w-4" /> {t('admin.raffles.live.hideContacts')}
                  </button>
                ) : (
                  <button type="button" className="btn-secondary" onClick={showContacts}>
                    <EyeIcon className="h-4 w-4" /> {t('admin.raffles.live.showContacts')}
                  </button>
                ))}
              {canProfile && (
                <button type="button" className="btn-secondary" onClick={openProfile}>
                  <UserIcon className="h-4 w-4" /> {t('admin.raffles.live.openProfile')}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-end justify-center gap-2">
              <label className="text-start">
                <span className="mb-1 block text-xs text-dark-400">
                  {t('admin.raffles.live.prize')}
                </span>
                <select
                  className="input w-auto"
                  value={prizeId}
                  aria-label={t('admin.raffles.live.prize')}
                  onChange={(e) => setPrizeId(e.target.value ? Number(e.target.value) : '')}
                >
                  <option value="">{t('admin.raffles.live.choosePrize')}</option>
                  {freePrizes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.slots.filter((s) => s.winner_id == null).length}/{p.quantity})
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn-primary"
                disabled={prizeId === '' || fix.isPending}
                onClick={() =>
                  prizeId !== '' && fix.mutate({ lookupId: lookup.lookup_id, prize: prizeId })
                }
              >
                {t('admin.raffles.live.fix')}
              </button>
            </div>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-dark-100">{t('admin.raffles.live.prizes')}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {live.prizes.map((prize) => (
              <div key={prize.id} className="rounded-2xl bg-dark-800/60 p-3">
                <div className="font-medium text-dark-50">{prize.title}</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {prize.slots.map((slot) => (
                    <span
                      key={slot.slot_no}
                      className={cn(
                        'rounded-lg px-2 py-0.5 text-sm tabular-nums',
                        slot.winner_id != null
                          ? 'bg-accent-500/15 text-accent-400'
                          : slot.needs_redraw
                            ? 'bg-error-500/15 text-error-400'
                            : 'bg-dark-700 text-dark-300',
                      )}
                    >
                      {slot.winner_id != null
                        ? `№${slot.live_number}`
                        : slot.needs_redraw
                          ? t('admin.raffles.live.redraw')
                          : t('admin.raffles.live.freeSlot')}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {!noEntries && live.total_entries <= MAX_GRID && (
          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-dark-100">
              {t('admin.raffles.live.numbers')}
            </h2>
            <ol
              className="flex flex-wrap gap-1 font-mono text-xs"
              aria-label={t('admin.raffles.live.numbers')}
            >
              {Array.from(
                { length: live.range.max - live.range.min + 1 },
                (_, i) => live.range.min + i,
              ).map((n) => (
                <li
                  key={n}
                  className={cn(
                    'min-w-[2.5rem] rounded px-1 py-0.5 text-center tabular-nums',
                    excluded.has(n)
                      ? 'bg-dark-800 text-dark-500 line-through'
                      : wonNumbers.has(n)
                        ? 'bg-accent-500 text-on-accent'
                        : 'bg-dark-800 text-dark-200',
                    card?.live_number === n && 'ring-2 ring-accent-400',
                  )}
                >
                  {n}
                </li>
              ))}
            </ol>
          </section>
        )}

        {live.snapshot_hash && (
          <p className="break-all text-center font-mono text-xs text-dark-500">
            {t('admin.raffles.live.hash')}: {live.snapshot_hash}
          </p>
        )}
        <p className="text-center text-xs text-dark-500">{t('admin.raffles.live.desktopHint')}</p>
      </div>
    </div>
  );
}
