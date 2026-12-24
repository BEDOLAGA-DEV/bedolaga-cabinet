import { useTranslation } from 'react-i18next';
import type { ContactChannel, ContactLinks as Links } from '@/api/raffles';
import { ChatIcon, PhoneIcon, TelegramIcon } from '@/components/icons';
import { cn } from '@/lib/utils';

const ICONS: Record<ContactChannel, React.ComponentType<{ className?: string }>> = {
  telegram: TelegramIcon,
  whatsapp: ChatIcon,
  phone: PhoneIcon,
};

/** «Связаться»: Telegram/WhatsApp — в новой вкладке, телефон — ссылка tel:. */
export function ContactLinks({
  links,
  preferred,
  size = 'md',
}: {
  links: Links | undefined;
  preferred?: ContactChannel | null;
  size?: 'sm' | 'md';
}) {
  const { t } = useTranslation();
  const channels = (['telegram', 'whatsapp', 'phone'] as const).filter((c) => links?.[c]);
  if (channels.length === 0) return <span className="text-xs text-dark-400">—</span>;
  return (
    <div className="flex flex-wrap gap-2">
      {channels.map((channel) => {
        const Icon = ICONS[channel];
        const href = links?.[channel] ?? '';
        const external = channel !== 'phone';
        return (
          <a
            key={channel}
            href={href}
            {...(external && { target: '_blank', rel: 'noopener noreferrer' })}
            className={cn(
              channel === preferred ? 'btn-primary' : 'btn-secondary',
              size === 'sm' && 'min-h-0 px-2 py-1 text-xs',
            )}
          >
            <Icon className="h-4 w-4" />
            {t(`raffle.contact.${channel}`)}
            {channel === preferred && size === 'md' && (
              <span className="text-xs">({t('admin.raffles.live.preferred')})</span>
            )}
          </a>
        );
      })}
    </div>
  );
}
