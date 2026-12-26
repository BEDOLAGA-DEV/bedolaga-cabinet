import { useTranslation } from 'react-i18next';
import type { RaffleThreshold } from '@/api/raffles';
import { formatRubles } from '@/utils/raffle';

/** Таблица начислений «сумма пополнения → билетов за платёж». */
export function ThresholdsTable({ thresholds }: { thresholds: RaffleThreshold[] }) {
  const { t } = useTranslation();
  const rows = [...thresholds].sort((a, b) => a.min_amount_kopeks - b.min_amount_kopeks);
  if (rows.length === 0) return null;
  return (
    <div className="bc-tariff-list overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-white/[0.08] bg-white/[0.03] text-dark-400">
          <tr>
            <th className="px-4 py-2.5 text-start font-medium">{t('raffle.thresholds.amount')}</th>
            <th className="px-4 py-2.5 text-end font-medium">{t('raffle.thresholds.tickets')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.min_amount_kopeks}
              className="border-t border-white/[0.06] first:border-t-0"
            >
              <td className="px-4 py-3 tabular-nums text-dark-100">
                {t('raffle.thresholds.from', { amount: formatRubles(row.min_amount_kopeks) })}
              </td>
              <td className="px-4 py-3 text-end font-semibold tabular-nums text-dark-50">
                {row.tickets}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
