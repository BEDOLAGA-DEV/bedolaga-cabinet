import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { landingApi, type PendingLandingPurchase } from '../../api/landings';
import { useOwnerPurchaseActivation } from '../../hooks/useOwnerPurchaseActivation';
import { TariffChoicePrompt } from '../subscription/TariffChoicePrompt';
import { Card } from '@/components/data-display/Card';
import { Button } from '@/components/primitives/Button';

function PendingLandingPurchaseRow({ purchase }: { purchase: PendingLandingPurchase }) {
  const { t } = useTranslation();
  const [activated, setActivated] = useState(false);
  const onActivated = useCallback(() => setActivated(true), []);
  const { activate, busy, error, choice } = useOwnerPurchaseActivation(onActivated);

  return (
    <li className="space-y-3 border-t border-dark-800/50 pt-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium text-dark-100">{purchase.tariff_name ?? '—'}</p>
          <p className="text-sm text-dark-400">
            {t('landing.pendingPurchasePeriod', { days: purchase.period_days })}
          </p>
        </div>
        {activated ? (
          <span className="text-sm text-success-400">{t('landing.purchaseActivated')}</span>
        ) : (
          !choice && (
            <Button size="sm" loading={busy} onClick={() => activate(purchase.token)}>
              {t('landing.activate')}
            </Button>
          )
        )}
      </div>
      {choice && !activated && (
        <div className="flex justify-center">
          <TariffChoicePrompt
            subscriptions={choice}
            busy={busy}
            onAnswer={(answer) => activate(purchase.token, answer)}
          />
        </div>
      )}
      {error && <p className="text-sm text-error-400">{error}</p>}
    </li>
  );
}

/** Landing purchases credited to this account that wait for its owner to activate them. */
export default function PendingLandingPurchases() {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ['landing-pending-purchases'],
    queryFn: landingApi.getMyPendingPurchases,
    staleTime: 30_000,
    retry: false,
  });

  if (!data || data.length === 0) return null;

  return (
    <Card>
      <h2 className="mb-4 text-lg font-semibold text-dark-100">
        {t('landing.pendingPurchasesTitle')}
      </h2>
      <ul className="space-y-3">
        {data.map((purchase) => (
          <PendingLandingPurchaseRow key={purchase.token} purchase={purchase} />
        ))}
      </ul>
    </Card>
  );
}
