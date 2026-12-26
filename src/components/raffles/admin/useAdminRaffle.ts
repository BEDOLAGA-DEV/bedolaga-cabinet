import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { adminRafflesApi } from '@/api/raffles';

/** id из маршрута и карточка розыгрыша для шапки подстраниц. */
export function useAdminRaffle() {
  const id = Number(useParams().id);
  const query = useQuery({
    queryKey: ['admin-raffle', id],
    queryFn: () => adminRafflesApi.get(id),
    enabled: Number.isFinite(id),
  });
  return { id, ...query };
}
