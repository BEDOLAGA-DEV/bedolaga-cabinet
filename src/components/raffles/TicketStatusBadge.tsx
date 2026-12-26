import { useTranslation } from 'react-i18next';
import type { TicketStatus } from '@/api/raffles';
import { cn } from '@/lib/utils';
import { TICKET_STATUS_TONE, ticketStatusKey } from '@/utils/raffle';

export function TicketStatusBadge({ status }: { status: TicketStatus | string }) {
  const { t } = useTranslation();
  const tone = TICKET_STATUS_TONE[status as TicketStatus] ?? TICKET_STATUS_TONE.burned;
  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        tone,
      )}
    >
      {t(ticketStatusKey(status))}
    </span>
  );
}
