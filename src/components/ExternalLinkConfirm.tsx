import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth';
import { useToast } from './Toast';
import { Card } from '@/components/data-display/Card';
import { Button } from '@/components/primitives/Button';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { getApiErrorMessage } from '../utils/api-error';

const INVALID_CONFIRMATION = 'Invalid or expired link confirmation';

interface ExternalLinkConfirmProps {
  /** `state` from link init: identifies the link this session started. */
  linkState: string;
  onDone: () => void;
  onCancel: () => void;
}

/**
 * Mini App linking through the external browser: the browser that went through the
 * provider shows a code, and only this session can finish the link with it.
 */
export function ExternalLinkConfirm({ linkState, onDone, onCancel }: ExternalLinkConfirmProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const confirmMutation = useMutation({
    mutationFn: (value: string) => authApi.linkServerConfirm(linkState, value),
    onSuccess: (response) => {
      setError(null);
      if (response.merge_required && response.merge_token) {
        onDone();
        navigate(`/merge/${response.merge_token}`, { replace: true });
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['linked-providers'] });
      const message = t('profile.accounts.linkSuccess');
      showToast({
        type: 'success',
        message: response.provider_email ? `${message} (${response.provider_email})` : message,
      });
      onDone();
    },
    onError: (err: unknown) => {
      // The field stays: the code may have been mistyped.
      setError(
        getApiErrorMessage(err, '') === INVALID_CONFIRMATION
          ? t('profile.accounts.linkConfirmInvalid')
          : getLocalizedApiErrorMessage(err, t('profile.accounts.linkError'), t),
      );
    },
  });

  const handleSubmit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    const value = code.trim();
    if (!value || confirmMutation.isPending) return;
    confirmMutation.mutate(value);
  };

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-3">
        <p className="text-sm text-dark-400">{t('profile.accounts.continueInBrowser')}</p>
        <div>
          <label htmlFor="external-link-code" className="label">
            {t('profile.accounts.linkConfirmEnterCode')}
          </label>
          <input
            id="external-link-code"
            type="text"
            value={code}
            maxLength={32}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="XXXX-XXXX"
            className="input font-mono tracking-[0.2em]"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </div>
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-error-500/30 bg-error-500/10 p-3 text-sm text-error-400"
          >
            {error}
          </div>
        )}
        <Button type="submit" fullWidth disabled={!code.trim()} loading={confirmMutation.isPending}>
          {t('profile.accounts.linkConfirm')}
        </Button>
        <button
          type="button"
          onClick={onCancel}
          className="w-full text-sm text-dark-400 transition-colors hover:text-dark-200"
        >
          {t('common.cancel')}
        </button>
      </form>
    </Card>
  );
}
