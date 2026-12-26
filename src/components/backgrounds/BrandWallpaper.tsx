import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * Фирменные обои кабинета («Плитки-виджеты»): оранжевое и фиолетовое свечение
 * и редкие звёзды. Свечения заметно плывут (цикл ~23–28 с, сдвиг до ~15%
 * экрана), чтобы фон не был полностью статичным.
 *
 * Дёшево для телефона: готовые радиальные градиенты без filter: blur, двигается
 * только transform (композитор, без перерисовки). При «уменьшении движения» и в
 * скрытой вкладке — стоят. Стили — src/styles/brand.css (.bc-wall).
 *
 * data-glisse-backdrop: над этим слоем стеклянные элементы могут преломлять фон.
 */
export function BrandWallpaper() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => {
      el.dataset.paused = document.hidden ? 'true' : 'false';
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  return createPortal(
    <div ref={ref} className="bc-wall" aria-hidden="true" data-glisse-backdrop="">
      <div className="bc-wall-glow bc-wall-or" />
      <div className="bc-wall-glow bc-wall-vi" />
      <div className="bc-wall-stars" />
    </div>,
    document.body,
  );
}

export default BrandWallpaper;
