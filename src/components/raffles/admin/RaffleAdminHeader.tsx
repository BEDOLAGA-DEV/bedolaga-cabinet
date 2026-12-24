import { useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { RaffleStatus } from '@/api/raffles';
import { AdminBackButton } from '@/components/admin/AdminBackButton';
import { IconTabs } from '@/components/admin/IconTabs';
import { PermissionGate } from '@/components/auth/PermissionGate';
import {
  BroadcastIcon,
  ChartBarIcon,
  ReceiptIcon,
  SettingsIcon,
  TrophyIcon,
  UsersIcon,
} from '@/components/icons';
import { cn } from '@/lib/utils';

export const RAFFLE_STATUS_TONE: Record<RaffleStatus, string> = {
  draft: 'bg-dark-500/20 text-dark-300',
  active: 'bg-success-500/15 text-success-400',
  frozen: 'bg-accent-500/15 text-accent-400',
  completed: 'bg-dark-500/20 text-dark-200',
  cancelled: 'bg-error-500/15 text-error-400',
};

export function RaffleStatusBadge({
  status,
  published,
}: {
  status: RaffleStatus;
  published?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className={cn('rounded px-2 py-0.5 text-xs', RAFFLE_STATUS_TONE[status])}>
        {t(`raffle.status.${status}`)}
      </span>
      {published != null && (
        <span
          className={cn(
            'rounded px-2 py-0.5 text-xs',
            published ? 'bg-accent-500/15 text-accent-400' : 'bg-dark-500/20 text-dark-400',
          )}
        >
          {t(published ? 'admin.raffles.published' : 'admin.raffles.unpublished')}
        </span>
      )}
    </span>
  );
}

const TABS = [
  { value: '', key: 'settings', icon: SettingsIcon },
  { value: '/stats', key: 'stats', icon: ChartBarIcon },
  { value: '/participants', key: 'participants', icon: UsersIcon },
  { value: '/accruals', key: 'accruals', icon: ReceiptIcon },
  { value: '/draw', key: 'draw', icon: TrophyIcon },
] as const;

interface Props {
  raffleId: number;
  title?: string;
  status?: RaffleStatus;
  published?: boolean;
}

/** Шапка страниц розыгрыша: назад к списку, статус, разделы и кнопка эфирной панели. */
export function RaffleAdminHeader({ raffleId, title, status, published }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const base = `/admin/raffles/${raffleId}`;
  const current = TABS.find((tab) => tab.value && pathname === `${base}${tab.value}`)?.value ?? '';
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <AdminBackButton to="/admin/raffles" />
          <div className="min-w-0 space-y-1">
            <h1 className="break-words text-xl font-bold text-dark-100">
              {title ?? `#${raffleId}`}
            </h1>
            {status && <RaffleStatusBadge status={status} published={published} />}
          </div>
        </div>
        {status && status !== 'draft' && status !== 'cancelled' && (
          <PermissionGate permission="raffle:draw">
            <a
              href={`${base}/live`}
              target="_blank"
              rel="noopener"
              className={cn('shrink-0', status === 'frozen' ? 'btn-primary' : 'btn-secondary')}
            >
              <BroadcastIcon className="h-4 w-4" /> {t('admin.raffles.openLive')}
            </a>
          </PermissionGate>
        )}
      </div>
      <IconTabs
        label={t('admin.raffles.sections')}
        value={current}
        tabs={TABS.map(({ value, key, icon }) => ({
          value,
          icon,
          label: t(`admin.raffles.tabs.${key}`),
        }))}
        onChange={(value) => navigate(`${base}${value}`)}
      />
    </div>
  );
}
