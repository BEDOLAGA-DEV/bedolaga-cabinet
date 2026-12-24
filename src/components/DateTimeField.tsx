import { cn } from '@/lib/utils';
import { DateField } from './DateField';

interface DateTimeFieldProps {
  /** 'YYYY-MM-DDTHH:mm' или '' — как у `<input type="datetime-local">`. */
  value: string;
  onChange: (value: string) => void;
  /** Подпись для скринридера: имя поля. */
  label: string;
  placeholder: string;
  timeLabel: string;
  /** Время, которое подставится при выборе даты. */
  defaultTime?: string;
  disabled?: boolean;
}

/**
 * Дата календарём кабинета и время рядом. Родной `datetime-local` на iPhone пустой
 * ничего не показывает и держит свою ширину: поле вылезало за карточку.
 */
export function DateTimeField({
  value,
  onChange,
  label,
  placeholder,
  timeLabel,
  defaultTime = '12:00',
  disabled,
}: DateTimeFieldProps) {
  const [date = '', time = ''] = value.split('T');
  return (
    <div className="flex gap-2">
      <DateField
        value={date}
        placeholder={placeholder}
        disabled={disabled}
        ariaLabel={label}
        onChange={(next) => onChange(`${next}T${time.slice(0, 5) || defaultTime}`)}
        className="input flex min-w-0 flex-1 items-center gap-2 text-start disabled:cursor-not-allowed disabled:opacity-50"
      />
      <input
        type="time"
        className={cn(
          'input w-[7.5rem] shrink-0 px-3 text-center [&::-webkit-calendar-picker-indicator]:hidden',
          !date && 'opacity-50',
        )}
        aria-label={`${label}: ${timeLabel}`}
        value={time.slice(0, 5) || defaultTime}
        disabled={disabled || !date}
        onChange={(e) => e.target.value && onChange(`${date}T${e.target.value}`)}
      />
    </div>
  );
}
