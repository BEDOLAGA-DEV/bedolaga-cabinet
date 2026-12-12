import { useEffect, useRef, useState } from 'react';

/** Подсчёт показываем один раз за открытие кабинета: дальше число просто стоит. */
let played = false;

/** Только для тестов: вернуть «ещё не играли». */
export function resetCountUp() {
  played = false;
}

const DURATION_MS = 700;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

interface CountUpTextProps {
  /** Готовая строка с числом внутри: «23 дня», «3 days free». */
  text: string;
  /** Число, которое стоит в строке. */
  value: number;
}

/**
 * Большое число на главной один раз отсчитывается от нуля до значения. Слово
 * рядом («дня») не меняется по ходу счёта: склонение берётся от итогового
 * числа, иначе подпись мигала бы «день — дня — дней». Под цифры заранее
 * отведена ширина итогового числа, поэтому текст справа не прыгает.
 *
 * Скринридер получает итоговую строку сразу, промежуточные кадры от него скрыты.
 */
export function CountUpText({ text, value }: CountUpTextProps) {
  const digits = String(value);
  const at = text.indexOf(digits);
  const animate = useRef(!played && value >= 2 && at >= 0 && !prefersReducedMotion());
  const [shown, setShown] = useState(animate.current ? 0 : value);
  const [done, setDone] = useState(!animate.current);

  // Запускаем один раз на монтировании; поздние обновления значения
  // показываются без счёта (done → берём value напрямую).
  // biome-ignore lint/correctness/useExhaustiveDependencies: счёт только при первом показе
  useEffect(() => {
    if (!animate.current) return;
    played = true;
    const target = value;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / DURATION_MS);
      const eased = 1 - (1 - p) ** 3;
      setShown(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else setDone(true);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (done || at < 0) return <>{text}</>;

  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, at)}
        <span className="inline-block text-right" style={{ minWidth: `${digits.length}ch` }}>
          {shown}
        </span>
        {text.slice(at + digits.length)}
      </span>
    </>
  );
}

export default CountUpText;
