import { lazy, Suspense } from 'react';

import { useBackgroundActive } from '@/components/backgrounds/BackgroundHost';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { useSnowEnabled } from '@/hooks/useSnowEnabled';

// Не lazyWithRetry: украшение не стоит ни перезагрузки страницы, ни экрана ошибки.
const SnowLayer = lazy(() => import('./SnowLayer').catch(() => ({ default: () => null })));

/**
 * Снег поверх любого фона. Как и BackgroundHost, живёт в App над <Routes>:
 * AppShell перемонтируется на каждом переходе, и снег начинался бы заново.
 */
export function SnowHost() {
  const active = useBackgroundActive();
  const reducedMotion = usePrefersReducedMotion();
  const enabled = useSnowEnabled({ enabled: active && !reducedMotion });

  if (!active || reducedMotion || !enabled) return null;
  return (
    <Suspense fallback={null}>
      <SnowLayer />
    </Suspense>
  );
}
