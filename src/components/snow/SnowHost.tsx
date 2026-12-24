import { lazy, Suspense } from 'react';

import { useBackgroundActive } from '@/components/backgrounds/BackgroundHost';
import { useAnimationConfig } from '@/components/backgrounds/BackgroundRenderer';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { useSnowEnabled } from '@/hooks/useSnowEnabled';
import type { SnowLayerProps } from './SnowLayer';

// Не lazyWithRetry: украшение не стоит ни перезагрузки страницы, ни экрана ошибки.
const SnowLayer = lazy(() =>
  import('./SnowLayer').catch(() => ({ default: (_props: SnowLayerProps) => null })),
);

/**
 * Снег поверх любого фона. Как и BackgroundHost, живёт в App над <Routes>:
 * AppShell перемонтируется на каждом переходе, и снег начинался бы заново.
 */
export function SnowHost() {
  const active = useBackgroundActive();
  const reducedMotion = usePrefersReducedMotion();
  const enabled = useSnowEnabled({ enabled: active && !reducedMotion });

  if (!active || reducedMotion || !enabled) return null;
  return <SnowLayerOverBackground />;
}

function SnowLayerOverBackground() {
  const background = useAnimationConfig();
  // Фон «снегопад» уже сыплет сам: второй снегопад не нужен, остаются сугробы.
  const backgroundSnows = background.enabled && background.type === 'snowfall';

  return (
    <Suspense fallback={null}>
      <SnowLayer falling={!backgroundSnows} />
    </Suspense>
  );
}
