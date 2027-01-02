/** VPN-приложение, с которого устройство забирает подписку: «Happ 4.12.0». */
export function ClientAppBadge({ app }: { app?: string | null }) {
  if (!app) return null;
  return (
    <span className="max-w-full truncate rounded-full bg-accent-500/15 px-2 py-0.5 text-[11px] font-medium text-accent-400">
      {app}
    </span>
  );
}
