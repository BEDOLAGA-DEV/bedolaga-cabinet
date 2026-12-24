import { useTranslation } from 'react-i18next';
import type { AdminPrize } from '@/api/raffles';
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from '@/components/icons';
import { I18nTextField } from '../I18nTextField';

interface Props {
  prizes: AdminPrize[];
  onChange: (prizes: AdminPrize[]) => void;
  /** После заморозки — только тексты: количество, порядок и состав закрыты. */
  textsOnly?: boolean;
  readOnly?: boolean;
}

export function PrizesEditor({ prizes, onChange, textsOnly, readOnly }: Props) {
  const { t } = useTranslation();
  const update = (index: number, patch: Partial<AdminPrize>) =>
    onChange(prizes.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  const move = (index: number, delta: number) => {
    const next = [...prizes];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange(next);
  };
  const structural = !readOnly && !textsOnly;

  return (
    <div className="space-y-3">
      {prizes.length === 0 && (
        <p className="text-sm text-dark-400">{t('admin.raffles.prizes.empty')}</p>
      )}
      {prizes.map((prize, index) => (
        <div
          key={prize.id ?? `new-${index}`}
          className="space-y-3 rounded-2xl border border-dark-700 bg-dark-800/40 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-dark-200">
              {t('admin.raffles.prizes.n', { n: index + 1 })}
            </span>
            {structural && (
              <div className="flex gap-1">
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={index === 0}
                  aria-label={t('admin.raffles.prizes.up')}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUpIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={index === prizes.length - 1}
                  aria-label={t('admin.raffles.prizes.down')}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDownIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className="btn-ghost text-error-400"
                  aria-label={t('admin.raffles.prizes.remove')}
                  onClick={() => onChange(prizes.filter((_, i) => i !== index))}
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
          <I18nTextField
            label={t('admin.raffles.prizes.title')}
            value={prize.title_i18n}
            onChange={(v) => update(index, { title_i18n: v })}
            disabled={readOnly}
            maxLength={200}
          />
          <I18nTextField
            label={t('admin.raffles.prizes.description')}
            value={prize.description_i18n ?? {}}
            onChange={(v) => update(index, { description_i18n: v })}
            multiline
            rows={2}
            disabled={readOnly}
          />
          <label className="block w-32">
            <span className="mb-1 block text-sm text-dark-200">
              {t('admin.raffles.prizes.quantity')}
            </span>
            <input
              className="input"
              type="number"
              min={1}
              max={1000}
              value={prize.quantity}
              disabled={!structural}
              onChange={(e) =>
                update(index, { quantity: Math.max(1, Number(e.target.value) || 1) })
              }
            />
          </label>
        </div>
      ))}
      {structural && (
        <button
          type="button"
          className="btn-secondary"
          onClick={() =>
            onChange([...prizes, { title_i18n: {}, description_i18n: {}, quantity: 1 }])
          }
        >
          <PlusIcon className="h-4 w-4" /> {t('admin.raffles.prizes.add')}
        </button>
      )}
    </div>
  );
}
