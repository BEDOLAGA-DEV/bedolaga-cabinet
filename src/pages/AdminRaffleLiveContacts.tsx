import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi } from '@/api/raffles';
import { UserIcon, XIcon } from '@/components/icons';
import { ContactLinks } from '@/components/raffles/admin/ContactLinks';
import { openLiveChannel, type LiveChannelMessage } from '@/components/raffles/admin/liveChannel';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { usePermissionStore } from '@/store/permissions';
import { raffleErrorMessage } from '@/utils/raffle';

/**
 * Окно ведущего с контактами победителя (raffle:draw + raffle:pii). Отдельное
 * окно без layout: эфирная вкладка ПДн не получает. Закрывается по «Скрыть
 * контакты» и по новому поиску в эфирной вкладке (BroadcastChannel).
 */
export default function AdminRaffleLiveContacts() {
  const { t } = useTranslation();
  const params = useParams();
  const id = Number(params.id);
  const lookupId = Number(params.lookupId);
  const canProfile = usePermissionStore((s) => s.hasAllPermissions('raffle:pii', 'users:read'));
  const [hidden, setHidden] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['raffle-live-contacts', id, lookupId],
    queryFn: () => adminRafflesApi.contacts(id, lookupId),
    enabled: !hidden && Number.isFinite(id) && Number.isFinite(lookupId),
    retry: false,
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });

  const hide = useCallback(() => {
    setHidden(true);
    window.close();
  }, []);

  useEffect(() => {
    const channel = openLiveChannel(id);
    if (!channel) return;
    channel.onmessage = (event: MessageEvent<LiveChannelMessage>) => {
      if (event.data?.type === 'hide') hide();
    };
    return () => channel.close();
  }, [id, hide]);

  const openProfile = async () => {
    try {
      const { url } = await adminRafflesApi.profileLink(id, lookupId);
      // biome-ignore lint: same-origin admin tab with the cabinet session, not an external link
      window.open(url, '_blank', 'noopener');
    } catch {
      // ссылка недоступна — права или новый поиск; окно остаётся как есть
    }
  };

  return (
    <div className="min-h-screen bg-dark-950 p-4 text-dark-100">
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-xl font-bold text-dark-100">{t('admin.raffles.live.contactsTitle')}</h1>
        {hidden ? (
          <p className="text-dark-300">{t('admin.raffles.live.contactsHidden')}</p>
        ) : (
          <>
            {isLoading && (
              <SkeletonGroup className="space-y-2">
                <Skeleton count={4} className="h-6 w-full" />
              </SkeletonGroup>
            )}
            {error && (
              <p role="alert" className="text-error-400">
                {raffleErrorMessage(error, t)}
              </p>
            )}
            {data && (
              <section className="bento-card space-y-3">
                <div className="text-4xl font-black tabular-nums text-dark-50">
                  №{data.live_number}
                </div>
                {!data.has_profile || !data.profile ? (
                  <p className="text-warning-400">{t('admin.raffles.live.noProfile')}</p>
                ) : (
                  <dl className="space-y-1 text-sm">
                    {(
                      [
                        ['last_name', data.profile.last_name],
                        ['first_name', data.profile.first_name],
                        ['middle_name', data.profile.middle_name],
                        ['phone', data.profile.phone],
                        [
                          'telegram_username',
                          data.profile.telegram_username && `@${data.profile.telegram_username}`,
                        ],
                        ['whatsapp', data.profile.whatsapp],
                      ] as const
                    )
                      .filter(([, v]) => v)
                      .map(([field, value]) => (
                        <div key={field} className="flex justify-between gap-3">
                          <dt className="text-dark-400">{t(`raffle.profile.fields.${field}`)}</dt>
                          <dd className="text-dark-50">{value}</dd>
                        </div>
                      ))}
                    {data.preferred_contact && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-dark-400">
                          {t('raffle.profile.fields.preferred_contact')}
                        </dt>
                        <dd className="text-dark-50">
                          {t(`raffle.contact.${data.preferred_contact}`)}
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
                <div className="space-y-1">
                  <div className="text-xs text-dark-400">{t('admin.raffles.live.contact')}</div>
                  <ContactLinks links={data.contact_links} preferred={data.preferred_contact} />
                </div>
              </section>
            )}
            <div className="flex flex-wrap gap-2">
              {canProfile && data && (
                <button type="button" className="btn-secondary" onClick={openProfile}>
                  <UserIcon className="h-4 w-4" /> {t('admin.raffles.live.openProfile')}
                </button>
              )}
              <button type="button" className="btn-secondary" onClick={hide}>
                <XIcon className="h-4 w-4" /> {t('admin.raffles.live.hideContacts')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
