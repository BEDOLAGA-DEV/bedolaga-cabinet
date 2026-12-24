import { useQuery } from '@tanstack/react-query';
import { Navigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi } from '@/api/raffles';
import PageLoader from '@/components/common/PageLoader';
import { raffleErrorMessage } from '@/utils/raffle';

/**
 * Промежуточный маршрут «Открыть профиль» из эфира: ссылку на карточку
 * пользователя получает уже новая вкладка, а не эфирная.
 */
export default function AdminRaffleLiveProfile() {
  const { t } = useTranslation();
  const params = useParams();
  const id = Number(params.id);
  const lookupId = Number(params.lookupId);
  const { data, error } = useQuery({
    queryKey: ['raffle-live-profile', id, lookupId],
    queryFn: () => adminRafflesApi.profileLink(id, lookupId),
    retry: false,
    gcTime: 0,
  });
  if (data?.url?.startsWith('/')) return <Navigate to={data.url} replace />;
  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-dark-950 p-6">
        <p role="alert" className="text-error-400">
          {raffleErrorMessage(error, t)}
        </p>
      </div>
    );
  }
  return <PageLoader variant="dark" />;
}
