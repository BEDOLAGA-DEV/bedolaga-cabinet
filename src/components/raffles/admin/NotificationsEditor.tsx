import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type NotificationEventKey, type NotificationRule } from '@/api/raffles';
import { Toggle } from '@/components/admin/Toggle';
import { PlusIcon, SendIcon, TrashIcon } from '@/components/icons';
import { raffleErrorMessage } from '@/utils/raffle';
import { I18nTextField } from '../I18nTextField';

const REMINDER_OFFSETS = [5, 3, 1, 0];
const PLACEHOLDERS =
  '{name} {raffle_title} {tickets_count} {active_tickets_count} {draw_date} {draw_time} {days_left} {stream_url} {raffle_url} {profile_url} {numbers}';

interface Props {
  raffleId: number;
  rules: NotificationRule[];
  onChange: (rules: NotificationRule[]) => void;
  readOnly?: boolean;
}

export function NotificationsEditor({ raffleId, rules, onChange, readOnly }: Props) {
  const { t } = useTranslation();
  const [testResult, setTestResult] = useState<Record<number, string>>({});
  const update = (index: number, patch: Partial<NotificationRule>) =>
    onChange(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const usedOffsets = new Set(
    rules.filter((r) => r.event_key === 'reminder').map((r) => r.offset_days),
  );
  const freeOffset = REMINDER_OFFSETS.find((o) => !usedOffsets.has(o));

  const sendTest = async (index: number, eventKey: NotificationEventKey, offset: number) => {
    setTestResult((s) => ({ ...s, [index]: t('common.loading') }));
    try {
      const result = await adminRafflesApi.testNotification(raffleId, eventKey, offset);
      const text = Object.entries(result)
        .map(([channel, status]) => `${channel}: ${status}`)
        .join(', ');
      setTestResult((s) => ({ ...s, [index]: text || t('admin.raffles.notifications.testSent') }));
    } catch (err) {
      setTestResult((s) => ({ ...s, [index]: raffleErrorMessage(err, t) }));
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-dark-400">
        {t('admin.raffles.notifications.placeholders', { list: PLACEHOLDERS })}
      </p>
      {rules.map((rule, index) => {
        const isReminder = rule.event_key === 'reminder';
        return (
          <div
            key={`${rule.event_key}-${rule.offset_days}-${index}`}
            className="space-y-3 rounded-2xl border border-dark-700 bg-dark-800/40 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-dark-100">
                {isReminder
                  ? t('admin.raffles.notifications.reminderN', { days: rule.offset_days })
                  : t(`admin.raffles.notifications.event.${rule.event_key}`)}
              </span>
              <div className="flex items-center gap-2">
                <Toggle
                  checked={rule.enabled}
                  disabled={readOnly}
                  aria-label={t('admin.raffles.notifications.enabled')}
                  onChange={() => update(index, { enabled: !rule.enabled })}
                />
                {isReminder && !readOnly && (
                  <button
                    type="button"
                    className="btn-ghost text-error-400"
                    aria-label={t('admin.raffles.notifications.remove')}
                    onClick={() => onChange(rules.filter((_, i) => i !== index))}
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              {isReminder && (
                <>
                  <label className="block">
                    <span className="mb-1 block text-xs text-dark-400">
                      {t('admin.raffles.notifications.offset')}
                    </span>
                    <select
                      className="input"
                      value={rule.offset_days}
                      disabled={readOnly}
                      onChange={(e) => update(index, { offset_days: Number(e.target.value) })}
                    >
                      {REMINDER_OFFSETS.filter(
                        (o) => o === rule.offset_days || !usedOffsets.has(o),
                      ).map((o) => (
                        <option key={o} value={o}>
                          {t('admin.raffles.notifications.daysBefore', { days: o })}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-dark-400">
                      {t('admin.raffles.notifications.time')}
                    </span>
                    <input
                      className="input"
                      type="time"
                      value={rule.send_time ?? '12:00'}
                      disabled={readOnly}
                      onChange={(e) => update(index, { send_time: e.target.value || null })}
                    />
                  </label>
                </>
              )}
              <label className="flex items-center gap-2 text-sm text-dark-200">
                <input
                  type="checkbox"
                  checked={rule.channel_telegram}
                  disabled={readOnly}
                  onChange={() => update(index, { channel_telegram: !rule.channel_telegram })}
                />
                Telegram
              </label>
              <label className="flex items-center gap-2 text-sm text-dark-200">
                <input
                  type="checkbox"
                  checked={rule.channel_email}
                  disabled={readOnly}
                  onChange={() => update(index, { channel_email: !rule.channel_email })}
                />
                Email
              </label>
            </div>
            <I18nTextField
              label={t('admin.raffles.notifications.text')}
              value={rule.text_i18n ?? {}}
              onChange={(v) => update(index, { text_i18n: Object.keys(v).length ? v : null })}
              multiline
              rows={3}
              hint={t('admin.raffles.notifications.textHint')}
              disabled={readOnly}
            />
            {!readOnly && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => sendTest(index, rule.event_key, rule.offset_days)}
                >
                  <SendIcon className="h-4 w-4" /> {t('admin.raffles.notifications.test')}
                </button>
                {testResult[index] && (
                  <span className="text-xs text-dark-300">{testResult[index]}</span>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!readOnly && freeOffset != null && (
        <button
          type="button"
          className="btn-secondary"
          onClick={() =>
            onChange([
              ...rules,
              {
                event_key: 'reminder',
                offset_days: freeOffset,
                send_time: '12:00',
                enabled: true,
                channel_telegram: true,
                channel_email: true,
                text_i18n: null,
              },
            ])
          }
        >
          <PlusIcon className="h-4 w-4" /> {t('admin.raffles.notifications.addReminder')}
        </button>
      )}
    </div>
  );
}
