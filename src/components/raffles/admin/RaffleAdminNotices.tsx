import { useTranslation } from 'react-i18next';
import type { AdminRaffleDetail } from '@/api/raffles';
import { InfoIcon, WarningIcon } from '@/components/icons';
import { formatDateTime } from '@/utils/raffle';

type NoticeFields = Pick<
  AdminRaffleDetail,
  'pii_encryption_ready' | 'profile_mode' | 'missed_while_unpublished' | 'accrual_gaps'
>;

/**
 * Предупреждения карточки розыгрыша: нет ключа шифрования анкет, платежи,
 * пропущенные за время снятия с публикации, и окна без начисления.
 */
export function RaffleAdminNotices({ raffle }: { raffle: NoticeFields }) {
  const { t, i18n } = useTranslation();
  const keyMissing = raffle.pii_encryption_ready === false;
  const missed = raffle.missed_while_unpublished ?? 0;
  const gaps = raffle.accrual_gaps ?? [];
  if (!keyMissing && missed <= 0 && gaps.length === 0) return null;

  return (
    <div className="space-y-2">
      {keyMissing && (
        <div
          role="alert"
          className="flex gap-3 rounded-2xl border border-warning-500/30 bg-warning-500/10 p-4"
        >
          <WarningIcon className="mt-0.5 h-5 w-5 shrink-0 text-warning-400" />
          <div className="space-y-1 text-sm">
            <p className="font-medium text-dark-50">{t('admin.raffles.notices.piiKeyTitle')}</p>
            <p className="text-dark-300">
              {t(
                raffle.profile_mode === 'none'
                  ? 'admin.raffles.notices.piiKeyNoProfile'
                  : 'admin.raffles.notices.piiKeyProfile',
              )}
            </p>
            <code className="block text-xs text-dark-400">RAFFLE_PII_ENCRYPTION_KEY</code>
          </div>
        </div>
      )}
      {missed > 0 && (
        <div className="flex gap-3 rounded-2xl border border-dark-700 bg-dark-800/40 p-4">
          <InfoIcon className="mt-0.5 h-5 w-5 shrink-0 text-accent-400" />
          <p className="text-sm text-dark-200">
            {t('admin.raffles.notices.missedWhileUnpublished', { count: missed })}
          </p>
        </div>
      )}
      {gaps.length > 0 && (
        <div className="flex gap-3 rounded-2xl border border-dark-700 bg-dark-800/40 p-4">
          <InfoIcon className="mt-0.5 h-5 w-5 shrink-0 text-dark-400" />
          <div className="space-y-1 text-sm">
            <p className="text-dark-200">{t('admin.raffles.notices.accrualGaps')}</p>
            <ul className="space-y-0.5 text-dark-400">
              {gaps.map((gap) => (
                <li key={`${gap.starts_at}-${gap.ends_at}`} className="tabular-nums">
                  {formatDateTime(gap.starts_at, i18n.language)} —{' '}
                  {formatDateTime(gap.ends_at, i18n.language)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
