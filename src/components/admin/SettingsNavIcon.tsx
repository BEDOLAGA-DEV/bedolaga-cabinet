import type { ComponentType } from 'react';
import {
  BellIcon,
  ChartBarIcon,
  CogIcon,
  CreditCardIcon,
  DevicesIcon,
  MonitorIcon,
  PaletteIcon,
  ServerIcon,
  SparklesIcon,
  SubscriptionIcon,
  UsersIcon,
} from '@/components/icons';

/** Значок раздела настроек: в конфиге — эмодзи-ключ, в меню — линейный значок. */
const ICONS: Record<string, ComponentType<{ className?: string }>> = {
  '🎨': PaletteIcon,
  '🌈': SparklesIcon,
  '📊': ChartBarIcon,
  '📱': DevicesIcon,
  '💳': CreditCardIcon,
  '📦': SubscriptionIcon,
  '🖥️': MonitorIcon,
  '👥': UsersIcon,
  '🔔': BellIcon,
  '🗄️': ServerIcon,
  '⚙️': CogIcon,
};

export function SettingsNavIcon({ icon }: { icon: string }) {
  const Icon = ICONS[icon];
  if (!Icon) return <span className="text-sm">{icon}</span>;
  return <Icon className="h-4 w-4 shrink-0 opacity-80" />;
}
