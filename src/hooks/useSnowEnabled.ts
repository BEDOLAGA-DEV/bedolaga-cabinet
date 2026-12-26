import { useQuery } from '@tanstack/react-query';

import { brandingApi } from '@/api/branding';

export const SNOW_QUERY_KEY = ['snow-enabled'] as const;

/** Снег в кабинете — настройка оператора. Пока ответа нет, снега нет. */
export function useSnowEnabled({ enabled = true }: { enabled?: boolean } = {}): boolean {
  const { data } = useQuery({
    queryKey: SNOW_QUERY_KEY,
    queryFn: brandingApi.getSnowEnabled,
    staleTime: 60_000,
    enabled,
  });
  return data?.enabled ?? false;
}
