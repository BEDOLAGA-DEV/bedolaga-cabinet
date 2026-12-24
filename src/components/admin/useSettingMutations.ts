import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminSettingsApi } from '../../api/adminSettings';
import { useToast } from '../Toast';
import { getLocalizedApiErrorMessage } from '../../utils/api-error-display';

/**
 * Save and reset for the settings lists. A refused change is shown, not
 * swallowed: 403 for a critical key edited by a delegated admin, 409 for a
 * key pinned in .env, 400 for an unsafe value.
 */
export function useSettingMutations() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const onError = (err: unknown) => {
    showToast({ type: 'error', message: getLocalizedApiErrorMessage(err, t('common.error'), t) });
    // A 403 means the list is stale (the key is read-only for this admin): refresh it.
    void queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
  };
  const onSuccess = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
  };

  const updateSettingMutation = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) =>
      adminSettingsApi.updateSetting(key, value),
    onSuccess,
    onError,
  });

  const resetSettingMutation = useMutation({
    mutationFn: (key: string) => adminSettingsApi.resetSetting(key),
    onSuccess,
    onError,
  });

  return { updateSettingMutation, resetSettingMutation };
}
