import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { currentLevel, rememberLevel, snowSupported } from './deviceLevel';
import { SnowScene } from './snowScene';

export default function SnowLayer(): ReactNode {
  const [enabled, setEnabled] = useState(() => snowSupported() && currentLevel() !== 'off');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const page = pageRef.current;
    if (!enabled || !canvas || !page) return;
    try {
      const scene = new SnowScene({ canvas, page }, currentLevel(), (level) => {
        rememberLevel(level);
        if (level === 'off') setEnabled(false);
      });
      return () => {
        scene.dispose();
      };
    } catch {
      // Украшение не должно ронять страницу: не завелось — значит, без снега.
      setEnabled(false);
    }
  }, [enabled]);

  if (!enabled) return null;

  // Снежинки — перед интерфейсом: выше шапки (44), но ниже окон, выпадающих меню
  // и нижней панели (50). Сугробы и снежки лежат на странице и едут вместе с ней.
  return createPortal(
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-snow-layer="flakes"
        className="pointer-events-none fixed inset-0 h-full w-full select-none print:!hidden"
        style={{ zIndex: 45, contain: 'strict', visibility: 'hidden' }}
      />
      {/* Слой в документе, а не на экране: сугробы прокручивает сам браузер. Он
          растянут по body и обрезает содержимое, поэтому страницу не удлиняет. */}
      <div
        ref={pageRef}
        aria-hidden="true"
        data-snow-layer="page"
        className="pointer-events-none absolute inset-0 select-none overflow-hidden print:!hidden"
        style={{ zIndex: 1 }}
      />
    </>,
    document.body,
  );
}
