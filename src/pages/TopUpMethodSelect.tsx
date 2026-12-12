import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon } from '@/components/icons';
import { motion } from 'framer-motion';

import { balanceApi } from '../api/balance';
import { useCurrency } from '../hooks/useCurrency';
import { staggerContainer, staggerItem } from '@/components/motion/transitions';
import PaymentMethodIcon from '@/components/PaymentMethodIcon';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';

export default function TopUpMethodSelect() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { formatAmount, currencySymbol } = useCurrency();

  const { data: paymentMethods, isLoading } = useQuery({
    queryKey: ['payment-methods'],
    queryFn: balanceApi.getPaymentMethods,
  });

  const handleMethodClick = (methodId: string) => {
    const params = new URLSearchParams();
    const amount = searchParams.get('amount');
    const returnTo = searchParams.get('returnTo');
    if (amount) params.set('amount', amount);
    if (returnTo) params.set('returnTo', returnTo);
    const qs = params.toString();
    navigate(`/balance/top-up/${methodId}${qs ? `?${qs}` : ''}`);
  };

  return (
    <motion.div
      className="space-y-6"
      variants={staggerContainer}
      initial="initial"
      animate="animate"
    >
      <motion.div variants={staggerItem}>
        <h1 className="text-[22px] font-extrabold tracking-[-0.02em] text-dark-50 sm:text-[28px]">
          {t('balance.selectPaymentMethod')}
        </h1>
      </motion.div>

      <motion.div variants={staggerItem}>
        {isLoading ? (
          <SkeletonGroup className="space-y-3">
            <Skeleton variant="card" count={3} className="h-16" />
          </SkeletonGroup>
        ) : !paymentMethods || paymentMethods.length === 0 ? (
          <div className="bento-card py-6 text-center text-sm text-dark-400">
            {t('balance.noPaymentMethods')}
          </div>
        ) : (
          <div className="bc-tariff-list">
            {paymentMethods.map((method) => {
              const methodKey = method.id.toLowerCase().replace(/-/g, '_');
              const translatedName = t(`balance.paymentMethods.${methodKey}.name`, {
                defaultValue: '',
              });
              const translatedDesc = t(`balance.paymentMethods.${methodKey}.description`, {
                defaultValue: '',
              });
              const desc = method.description || translatedDesc;

              return (
                <button
                  key={method.id}
                  type="button"
                  disabled={!method.is_available}
                  onClick={() => method.is_available && handleMethodClick(method.id)}
                  className="bc-tariff-row flex w-full items-center gap-3.5 text-start disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <PaymentMethodIcon method={methodKey} className="h-10 w-10 flex-shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-dark-50">
                      {method.name || translatedName}
                    </span>
                    {desc && <span className="mt-0.5 block text-sm text-dark-400">{desc}</span>}
                    <span className="mt-1 block text-xs tabular-nums text-dark-500">
                      {formatAmount(method.min_amount_kopeks / 100, 0)} –{' '}
                      {formatAmount(method.max_amount_kopeks / 100, 0)}
                      {'\u00A0'}
                      {currencySymbol}
                    </span>
                  </span>
                  <ChevronRightIcon className="h-4 w-4 flex-shrink-0 text-dark-500 rtl:rotate-180" />
                </button>
              );
            })}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
