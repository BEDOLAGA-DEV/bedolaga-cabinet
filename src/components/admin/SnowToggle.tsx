import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { brandingApi } from '@/api/branding';
import { SNOW_QUERY_KEY, useSnowEnabled } from '@/hooks/useSnowEnabled';
import { Toggle } from './Toggle';

export function SnowToggle() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const enabled = useSnowEnabled();

  const mutation = useMutation({
    mutationFn: brandingApi.updateSnowEnabled,
    // Тот же кэш читает SnowHost: снег появляется и пропадает без перезагрузки.
    onSuccess: (data) => queryClient.setQueryData(SNOW_QUERY_KEY, data),
  });

  return (
    <div>
      <div className="flex items-center justify-between gap-4 rounded-xl bg-dark-700/30 p-4">
        <div className="min-w-0">
          <span className="font-medium text-dark-100">{t('admin.backgrounds.snow')}</span>
          <p className="text-sm text-dark-400">{t('admin.backgrounds.snowDesc')}</p>
        </div>
        <Toggle
          checked={enabled}
          onChange={() => mutation.mutate(!enabled)}
          disabled={mutation.isPending}
          aria-label={t('admin.backgrounds.snow')}
        />
      </div>
      {mutation.isError && (
        <p role="alert" className="mt-2 text-sm text-error-400">
          {t('common.error')}
        </p>
      )}
    </div>
  );
}
