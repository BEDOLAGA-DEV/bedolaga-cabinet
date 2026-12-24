import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { currentLevel, rememberLevel, snowSupported } from './deviceLevel';
import { SnowScene } from './snowScene';

export interface SnowLayerProps {
  /** false — фон сам рисует снегопад, слой оставляет только сугробы. */
  falling: boolean;
}

export default function SnowLayer({ falling }: SnowLayerProps): ReactNode {
  const [enabled, setEnabled] = useState(() => snowSupported() && currentLevel() !== 'off');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SnowScene | null>(null);
  const fallingRef = useRef(falling);

  useEffect(() => {
    const canvas = canvasRef.current;
    const page = pageRef.current;
    if (!enabled || !canvas || !page) return;
    try {
      const scene = new SnowScene({ canvas, page }, fallingRef.current, currentLevel(), (level) => {
        rememberLevel(level);
        if (level === 'off') setEnabled(false);
      });
      sceneRef.current = scene;
      return () => {
        scene.dispose();
        sceneRef.current = null;
      };
    } catch {
      // Украшение не должно ронять страницу: не завелось — значит, без снега.
      setEnabled(false);
    }
  }, [enabled]);

  useEffect(() => {
    fallingRef.current = falling;
    sceneRef.current?.setFalling(falling);
  }, [falling]);

  if (!enabled) return null;

  // z-index 1 — над содержимым страницы, но ниже всего, что открывается поверх
  // неё: выпадающие списки кабинета начинаются с 10, шапка, нижняя панель и
  // окна — с 40. Снег карточек уходит под шапку и панель вместе с карточками.
  return createPortal(
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-snow-layer="flakes"
        className="pointer-events-none fixed inset-0 h-full w-full select-none print:!hidden"
        style={{ zIndex: 1, contain: 'strict', visibility: 'hidden' }}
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
