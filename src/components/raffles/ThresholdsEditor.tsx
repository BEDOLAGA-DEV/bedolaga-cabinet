import { useTranslation } from 'react-i18next';
import { PlusIcon, TrashIcon } from '@/components/icons';
import { MAX_THRESHOLDS, type ThresholdError, type ThresholdRow } from '@/utils/raffle';

let seq = 0;
export function newThresholdRow(amount = '', tickets = ''): ThresholdRow {
  seq += 1;
  return { key: `t${seq}`, amount, tickets };
}

interface ThresholdsEditorProps {
  rows: ThresholdRow[];
  onChange: (rows: ThresholdRow[]) => void;
  errors?: Record<string, ThresholdError>;
  disabled?: boolean;
}

/** Пороги «от суммы → билетов»: добавить, изменить, удалить. Сумма — в рублях. */
export function ThresholdsEditor({ rows, onChange, errors = {}, disabled }: ThresholdsEditorProps) {
  const { t } = useTranslation();
  const update = (key: string, patch: Partial<ThresholdRow>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  return (
    <div className="space-y-3">
      {rows.length === 0 && (
        <p className="text-sm text-dark-400">{t('admin.raffles.thresholds.empty')}</p>
      )}
      {rows.map((row, index) => (
        <div key={row.key} className="space-y-1">
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1">
              <span className="mb-1.5 block text-sm font-medium text-dark-300">
                {t('admin.raffles.thresholds.amount')}
              </span>
              <input
                className="input"
                inputMode="decimal"
                value={row.amount}
                disabled={disabled}
                aria-label={t('admin.raffles.thresholds.amountRow', { n: index + 1 })}
                onChange={(e) => update(row.key, { amount: e.target.value })}
              />
            </label>
            <label className="w-24 shrink-0 sm:w-32">
              <span className="mb-1.5 block text-sm font-medium text-dark-300">
                {t('admin.raffles.thresholds.tickets')}
              </span>
              <input
                className="input"
                inputMode="numeric"
                value={row.tickets}
                disabled={disabled}
                aria-label={t('admin.raffles.thresholds.ticketsRow', { n: index + 1 })}
                onChange={(e) => update(row.key, { tickets: e.target.value })}
              />
            </label>
            {!disabled && (
              <button
                type="button"
                className="btn-icon shrink-0 text-error-400"
                aria-label={t('admin.raffles.thresholds.remove', { n: index + 1 })}
                onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            )}
          </div>
          {errors[row.key] && (
            <p role="alert" className="text-xs text-error-400">
              {t(`admin.raffles.thresholds.error.${errors[row.key]}`)}
            </p>
          )}
        </div>
      ))}
      {!disabled && rows.length < MAX_THRESHOLDS && (
        <button
          type="button"
          className="btn-secondary w-full sm:w-auto"
          onClick={() => onChange([...rows, newThresholdRow()])}
        >
          <PlusIcon className="h-4 w-4" /> {t('admin.raffles.thresholds.add')}
        </button>
      )}
    </div>
  );
}
