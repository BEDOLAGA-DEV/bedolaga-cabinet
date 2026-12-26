import { useTranslation } from 'react-i18next';
import { useNow } from '@/hooks/useNow';
import { countdownParts } from '@/utils/raffle';

export function RaffleCountdown({ drawAt }: { drawAt: string }) {
  const { t } = useTranslation();
  const now = useNow(1000);
  const parts = countdownParts(drawAt, now);
  if (!parts) return <p className="text-sm text-dark-300">{t('raffle.countdown.started')}</p>;
  const cells: [number, string][] = [
    [parts.days, t('raffle.countdown.days')],
    [parts.hours, t('raffle.countdown.hours')],
    [parts.minutes, t('raffle.countdown.minutes')],
    [parts.seconds, t('raffle.countdown.seconds')],
  ];
  return (
    <div className="bc-steps-grid gap-2" role="timer" aria-live="off">
      {cells.map(([value, label]) => (
        <div key={label} className="bc-step rounded-2xl px-2 py-3 text-center">
          <div className="text-2xl font-bold tabular-nums text-dark-50">
            {String(value).padStart(2, '0')}
          </div>
          <div className="mt-0.5 break-words text-xs text-dark-400">{label}</div>
        </div>
      ))}
    </div>
  );
}
