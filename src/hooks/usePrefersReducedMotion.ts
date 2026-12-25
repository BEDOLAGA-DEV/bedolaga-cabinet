import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(QUERY);
  // Safari до 14 и старые WebView не знают addEventListener у MediaQueryList.
  if (!media.addEventListener) {
    media.addListener(onChange);
    return () => media.removeListener(onChange);
  }
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

const read = () => window.matchMedia(QUERY).matches;

/** «Меньше движения» в системе; переключение подхватывается без перезагрузки. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, read);
}
