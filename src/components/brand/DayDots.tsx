import { type CSSProperties, useEffect, useRef } from 'react';

export const DAY_DOTS_TOTAL = 30;

export type DayDotsVariant = 'live' | 'dim' | 'off';

/**
 * Сколько точек зажечь: оставшиеся дни, но не больше 30 (длинная подписка —
 * горят все, точное число показывает подпись). Меньше суток — одна точка.
 */
export function litDots(daysLeft: number, hoursLeft = 0): number {
  if (daysLeft >= 1) return Math.min(DAY_DOTS_TOTAL, Math.floor(daysLeft));
  return hoursLeft > 0 ? 1 : 0;
}

/**
 * 30 точек — остаток дней, как на сайте (.dots). Слева направо: оранжевые
 * начинаются в левом верхнем углу, прошедшие дни гаснут с правого нижнего.
 * Последняя оранжевая — «сегодня», пульсирует (погаснет следующей).
 *
 * live — оранжевые; dim — горят приглушённо (трафик закончился, срок ещё идёт);
 * off — все погасли (подписка закончилась).
 *
 * Только украшение: число дней рядом говорит то же словами (aria-hidden).
 * Загорание и пульс идут, только пока блок на экране. Стили — styles/brand.css.
 */
export function DayDots({
  lit,
  variant = 'live',
  className = '',
}: {
  lit: number;
  variant?: DayDotsVariant;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const n = Math.max(0, Math.min(DAY_DOTS_TOTAL, lit));

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      el.classList.add('on');
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add('on');
          el.classList.remove('paused');
        } else if (el.classList.contains('on')) {
          el.classList.add('paused');
        }
      },
      { threshold: 0.1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={`bc-dots ${variant === 'live' ? '' : variant} ${className}`}
    >
      {Array.from({ length: DAY_DOTS_TOTAL }, (_, i) => {
        const on = variant !== 'off' && i < n;
        const now = on && i === n - 1;
        return (
          <b
            key={i}
            className={on ? (now ? 'o now' : 'o') : undefined}
            style={on ? ({ '--i': i } as CSSProperties) : undefined}
          />
        );
      })}
    </div>
  );
}

export default DayDots;
