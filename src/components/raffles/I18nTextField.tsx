import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RAFFLE_TEXT_LANGS, type I18nText, type RaffleTextLang } from '@/api/raffles';
import { cn } from '@/lib/utils';

interface I18nTextFieldProps {
  label: string;
  value: I18nText;
  onChange: (value: I18nText) => void;
  multiline?: boolean;
  rows?: number;
  hint?: string;
  disabled?: boolean;
  maxLength?: number;
}

/**
 * Текст розыгрыша по языкам бэкенда (ru/en/ua/zh/fa). Пустой язык не
 * отправляется: пользователю сервер отдаёт текст на запасном языке.
 */
export function I18nTextField({
  label,
  value,
  onChange,
  multiline,
  rows = 4,
  hint,
  disabled,
  maxLength,
}: I18nTextFieldProps) {
  const { t } = useTranslation();
  const [lang, setLang] = useState<RaffleTextLang>('ru');
  const text = value[lang] ?? '';
  const set = (next: string) => {
    const copy = { ...value };
    if (next) copy[lang] = next;
    else delete copy[lang];
    onChange(copy);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-dark-300">{label}</span>
        <div className="flex gap-1" role="tablist" aria-label={t('admin.raffles.form.language')}>
          {RAFFLE_TEXT_LANGS.map((code) => (
            <button
              key={code}
              type="button"
              role="tab"
              aria-selected={code === lang}
              onClick={() => setLang(code)}
              className={cn(
                'relative rounded-lg px-2 py-1 text-xs font-medium uppercase transition-colors',
                code === lang
                  ? 'bg-accent-500 text-on-accent'
                  : 'bg-dark-700/60 text-dark-400 hover:text-dark-200',
              )}
            >
              {code}
              {value[code] && code !== lang && (
                <span className="absolute -end-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-success-400" />
              )}
            </button>
          ))}
        </div>
      </div>
      {multiline ? (
        <textarea
          className="input min-h-[96px]"
          rows={rows}
          dir={lang === 'fa' ? 'rtl' : 'ltr'}
          value={text}
          disabled={disabled}
          maxLength={maxLength}
          aria-label={`${label} (${lang})`}
          onChange={(e) => set(e.target.value)}
        />
      ) : (
        <input
          className="input"
          dir={lang === 'fa' ? 'rtl' : 'ltr'}
          value={text}
          disabled={disabled}
          maxLength={maxLength}
          aria-label={`${label} (${lang})`}
          onChange={(e) => set(e.target.value)}
        />
      )}
      {hint && <p className="text-xs text-dark-500">{hint}</p>}
    </div>
  );
}
