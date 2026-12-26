import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { landingApi, type PurchaseStatus } from '../api/landings';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import {
  tariffChoiceFromError,
  type AccountTariffChoiceAnswer,
  type TariffChoiceSubscription,
} from '../utils/tariffChoice';

/**
 * Activation of a landing purchase credited to the signed-in owner's account.
 * Multi-tariff: when the tariff is already live the server asks (409
 * `tariff_choice_required` with the owner's subscriptions), and the answer repeats
 * the request — add the days to a chosen subscription or activate a separate copy.
 */
export function useOwnerPurchaseActivation(onActivated: (result: PurchaseStatus) => void) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<TariffChoiceSubscription[] | null>(null);
  const running = useRef(false);

  const activate = useCallback(
    async (token: string, answer?: AccountTariffChoiceAnswer) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      setError(null);
      try {
        const result = await landingApi.activateMyPurchase(token, answer);
        setChoice(null);
        // Marked stale only: the dashboard row keeps showing the result until the next visit.
        void queryClient.invalidateQueries({
          queryKey: ['landing-pending-purchases'],
          refetchType: 'none',
        });
        void queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        void queryClient.invalidateQueries({ queryKey: ['subscription'] });
        onActivated(result);
      } catch (err) {
        const subscriptions = tariffChoiceFromError(err);
        setChoice(subscriptions);
        if (!subscriptions) {
          setError(getLocalizedApiErrorMessage(err, t('landing.activationFailed'), t));
        }
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [onActivated, queryClient, t],
  );

  return { activate, busy, error, choice };
}
