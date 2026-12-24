import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  adminRafflesApi,
  PROFILE_FIELDS,
  type CarryOverMode,
  type ProfileMode,
  type RaffleStatus,
} from '@/api/raffles';
import { resolveNewsMediaUrl } from '@/api/newsMedia';
import { Toggle } from '@/components/admin/Toggle';
import { UploadIcon } from '@/components/icons';
import { isFieldEditable, raffleErrorMessage } from '@/utils/raffle';
import { I18nTextField } from '../I18nTextField';
import type { RaffleFormState } from './raffleForm';

interface Props {
  form: RaffleFormState;
  onChange: (form: RaffleFormState) => void;
  status: RaffleStatus;
  raffleId?: number;
  bannerUrl?: string | null;
  realPaymentMethods: string[];
  readOnly?: boolean;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-dark-700 bg-dark-800/40 p-4">
      <h2 className="text-lg font-semibold text-dark-100">{title}</h2>
      {children}
    </section>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block text-sm text-dark-200">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-dark-400">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

export function RaffleSettingsForm({
  form,
  onChange,
  status,
  raffleId,
  bannerUrl,
  realPaymentMethods,
  readOnly,
}: Props) {
  const { t } = useTranslation();
  const [bannerPreview, setBannerPreview] = useState<string | null>(bannerUrl ?? null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const set = <K extends keyof RaffleFormState>(key: K, value: RaffleFormState[K]) =>
    onChange({ ...form, [key]: value });
  const locked = (field: string) => readOnly || !isFieldEditable(status, field);

  const { data: targets } = useQuery({
    queryKey: ['admin-raffles', 'carry-targets'],
    queryFn: () => adminRafflesApi.list({ limit: 200 }),
    enabled: !locked('carry_over_target_id'),
    select: (data) =>
      data.items.filter(
        (r) => r.id !== raffleId && (r.status === 'draft' || r.status === 'active'),
      ),
  });

  const upload = async (file: File) => {
    setUploadError(null);
    setUploading(true);
    try {
      const result = await adminRafflesApi.uploadBanner(file);
      setBannerPreview(result.url);
      set('banner_media_path', result.banner_media_path);
    } catch (err) {
      setUploadError(raffleErrorMessage(err, t));
    } finally {
      setUploading(false);
    }
  };

  const setField = (
    field: (typeof PROFILE_FIELDS)[number],
    key: 'enabled' | 'required',
    v: boolean,
  ) => {
    const current = form.profile_fields[field];
    const next = { ...current, [key]: v };
    if (key === 'enabled' && !v) next.required = false;
    if (key === 'required' && v) next.enabled = true;
    set('profile_fields', { ...form.profile_fields, [field]: next });
  };

  return (
    <div className="space-y-4">
      <Section title={t('admin.raffles.form.basics')}>
        <I18nTextField
          label={t('admin.raffles.form.title')}
          value={form.title_i18n}
          onChange={(v) => set('title_i18n', v)}
          disabled={locked('title_i18n')}
          maxLength={200}
        />
        <I18nTextField
          label={t('admin.raffles.form.description')}
          value={form.description_i18n}
          onChange={(v) => set('description_i18n', v)}
          multiline
          rows={6}
          hint={t('admin.raffles.form.htmlHint')}
          disabled={locked('description_i18n')}
        />
        <I18nTextField
          label={t('admin.raffles.form.rules')}
          value={form.rules_i18n}
          onChange={(v) => set('rules_i18n', v)}
          multiline
          rows={6}
          hint={t('admin.raffles.form.htmlHint')}
          disabled={locked('rules_i18n')}
        />
        <div className="space-y-2">
          <span className="text-sm font-medium text-dark-200">
            {t('admin.raffles.form.banner')}
          </span>
          {bannerPreview && (
            <img
              src={resolveNewsMediaUrl(bannerPreview, true)}
              alt=""
              className="aspect-[3/1] w-full max-w-md rounded-2xl object-cover"
            />
          )}
          {!locked('banner_media_path') && (
            <div className="flex flex-wrap gap-2">
              <label className="btn-secondary cursor-pointer">
                <UploadIcon className="h-4 w-4" />
                {uploading ? t('common.loading') : t('admin.raffles.form.uploadBanner')}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) upload(file);
                    e.target.value = '';
                  }}
                />
              </label>
              {form.banner_media_path && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    set('banner_media_path', null);
                    setBannerPreview(null);
                  }}
                >
                  {t('admin.raffles.form.removeBanner')}
                </button>
              )}
            </div>
          )}
          {uploadError && (
            <p role="alert" className="text-xs text-error-400">
              {uploadError}
            </p>
          )}
        </div>
        <label className="block">
          <span className="mb-1 block text-sm text-dark-200">
            {t('admin.raffles.form.streamUrl')}
          </span>
          <input
            className="input"
            type="url"
            placeholder="https://"
            value={form.stream_url}
            disabled={locked('stream_url')}
            onChange={(e) => set('stream_url', e.target.value)}
          />
        </label>
      </Section>

      <Section title={t('admin.raffles.form.dates')}>
        <label className="block">
          <span className="mb-1 block text-sm text-dark-200">
            {t('admin.raffles.form.timezone')}
          </span>
          <input
            className="input"
            value={form.timezone}
            disabled={locked('timezone')}
            placeholder="Europe/Moscow"
            onChange={(e) => set('timezone', e.target.value)}
          />
          <span className="mt-1 block text-xs text-dark-400">
            {t('admin.raffles.form.timezoneHint')}
          </span>
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          {(['accrual_starts_at', 'accrual_ends_at', 'draw_at'] as const).map((field) => (
            <label key={field} className="block">
              <span className="mb-1 block text-sm text-dark-200">
                {t(`admin.raffles.form.${field}`)}
              </span>
              <input
                className="input"
                type="datetime-local"
                value={form[field]}
                disabled={locked(field)}
                onChange={(e) => set(field, e.target.value)}
              />
            </label>
          ))}
        </div>
        <p className="text-xs text-dark-400">
          {t('admin.raffles.form.datesInZone', { tz: form.timezone || '—' })}
        </p>
      </Section>

      <Section title={t('admin.raffles.form.profile')}>
        <label className="block">
          <span className="mb-1 block text-sm text-dark-200">
            {t('admin.raffles.form.profileMode')}
          </span>
          <select
            className="input"
            value={form.profile_mode}
            disabled={locked('profile_mode')}
            onChange={(e) => set('profile_mode', e.target.value as ProfileMode)}
          >
            {(['none', 'before_draw', 'at_handover'] as const).map((mode) => (
              <option key={mode} value={mode}>
                {t(`admin.raffles.profileMode.${mode}`)}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-dark-400">
            {t(`admin.raffles.profileModeHint.${form.profile_mode}`)}
          </span>
        </label>
        {form.profile_mode !== 'none' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-dark-400">
                <tr>
                  <th className="py-1 text-start font-medium">{t('admin.raffles.form.field')}</th>
                  <th className="py-1 text-center font-medium">
                    {t('admin.raffles.form.enabled')}
                  </th>
                  <th className="py-1 text-center font-medium">
                    {t('admin.raffles.form.required')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {PROFILE_FIELDS.map((field) => (
                  <tr key={field} className="border-t border-dark-700">
                    <td className="py-1 text-dark-100">{t(`raffle.profile.fields.${field}`)}</td>
                    <td className="py-1">
                      <div className="flex justify-center">
                        <Toggle
                          checked={form.profile_fields[field].enabled}
                          disabled={locked('profile_fields')}
                          aria-label={`${t(`raffle.profile.fields.${field}`)}: ${t('admin.raffles.form.enabled')}`}
                          onChange={() =>
                            setField(field, 'enabled', !form.profile_fields[field].enabled)
                          }
                        />
                      </div>
                    </td>
                    <td className="py-1">
                      <div className="flex justify-center">
                        <Toggle
                          checked={form.profile_fields[field].required}
                          disabled={locked('profile_fields')}
                          aria-label={`${t(`raffle.profile.fields.${field}`)}: ${t('admin.raffles.form.required')}`}
                          onChange={() =>
                            setField(field, 'required', !form.profile_fields[field].required)
                          }
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {form.profile_mode !== 'none' && (
          <p className="text-xs text-dark-400">
            {t('admin.raffles.form.consentPageHint')}{' '}
            <Link
              to="/admin/legal-pages?tab=raffleConsent"
              className="text-accent-400 underline-offset-2 hover:underline"
            >
              {t('admin.raffles.form.consentPageLink')}
            </Link>
          </p>
        )}
      </Section>

      <Section title={t('admin.raffles.form.accrual')}>
        <Row
          label={t('admin.raffles.form.countRecurrent')}
          hint={t('admin.raffles.form.countRecurrentHint')}
        >
          <Toggle
            checked={form.count_recurrent_payments}
            disabled={locked('count_recurrent_payments')}
            aria-label={t('admin.raffles.form.countRecurrent')}
            onChange={() => set('count_recurrent_payments', !form.count_recurrent_payments)}
          />
        </Row>
        <label className="block">
          <span className="mb-1 block text-sm text-dark-200">
            {t('admin.raffles.form.maxTicketsPerUser')}
          </span>
          <input
            className="input w-40"
            inputMode="numeric"
            value={form.max_tickets_per_user}
            disabled={locked('max_tickets_per_user')}
            placeholder={t('admin.raffles.form.maxTicketsUnlimited')}
            onChange={(e) => set('max_tickets_per_user', e.target.value.replace(/\D/g, ''))}
          />
          <span className="mt-1 block text-xs text-dark-400">
            {t('admin.raffles.form.maxTicketsPerUserHint')}
          </span>
        </label>
      </Section>

      <Section title={t('admin.raffles.form.carry')}>
        {(['carry_over_mode', 'winner_carry_over_mode'] as const).map((field) => (
          <label key={field} className="block">
            <span className="mb-1 block text-sm text-dark-200">
              {t(`admin.raffles.form.${field}`)}
            </span>
            <select
              className="input"
              value={form[field]}
              disabled={locked(field)}
              onChange={(e) => set(field, e.target.value as CarryOverMode)}
            >
              <option value="burn">{t('admin.raffles.carryMode.burn')}</option>
              <option value="carry">{t('admin.raffles.carryMode.carry')}</option>
            </select>
          </label>
        ))}
        <label className="block">
          <span className="mb-1 block text-sm text-dark-200">
            {t('admin.raffles.form.carryTarget')}
          </span>
          <select
            className="input"
            value={form.carry_over_target_id}
            disabled={locked('carry_over_target_id')}
            onChange={(e) => set('carry_over_target_id', e.target.value)}
          >
            <option value="">{t('admin.raffles.form.carryTargetNone')}</option>
            {form.carry_over_target_id &&
              !targets?.some((r) => String(r.id) === form.carry_over_target_id) && (
                <option value={form.carry_over_target_id}>#{form.carry_over_target_id}</option>
              )}
            {targets?.map((r) => (
              <option key={r.id} value={String(r.id)}>
                #{r.id} {r.title}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-dark-400">
            {t('admin.raffles.form.carryTargetHint')}
          </span>
        </label>
        <Row label={t('admin.raffles.form.onePrizePerUser')}>
          <Toggle
            checked={form.one_prize_per_user}
            disabled={locked('one_prize_per_user')}
            aria-label={t('admin.raffles.form.onePrizePerUser')}
            onChange={() => set('one_prize_per_user', !form.one_prize_per_user)}
          />
        </Row>
      </Section>

      <Section title={t('admin.raffles.form.other')}>
        <Row label={t('admin.raffles.form.excludeAdmins')}>
          <Toggle
            checked={form.exclude_admins}
            disabled={locked('exclude_admins')}
            aria-label={t('admin.raffles.form.excludeAdmins')}
            onChange={() => set('exclude_admins', !form.exclude_admins)}
          />
        </Row>
        <Row
          label={t('admin.raffles.form.publishNumbers')}
          hint={t('admin.raffles.form.publishNumbersHint')}
        >
          <Toggle
            checked={form.publish_numbers_after_draw}
            disabled={locked('publish_numbers_after_draw')}
            aria-label={t('admin.raffles.form.publishNumbers')}
            onChange={() => set('publish_numbers_after_draw', !form.publish_numbers_after_draw)}
          />
        </Row>
        <Row label={t('admin.raffles.form.autoFreeze')}>
          <Toggle
            checked={form.auto_freeze_enabled}
            disabled={locked('auto_freeze_minutes_before_draw')}
            aria-label={t('admin.raffles.form.autoFreeze')}
            onChange={() => set('auto_freeze_enabled', !form.auto_freeze_enabled)}
          />
        </Row>
        {form.auto_freeze_enabled && (
          <label className="block">
            <span className="mb-1 block text-sm text-dark-200">
              {t('admin.raffles.form.autoFreezeMinutes')}
            </span>
            <input
              className="input w-32"
              inputMode="numeric"
              value={form.auto_freeze_minutes}
              disabled={locked('auto_freeze_minutes_before_draw')}
              onChange={(e) => set('auto_freeze_minutes', e.target.value)}
            />
          </label>
        )}
        <div className="space-y-2">
          <span className="text-sm text-dark-200">{t('admin.raffles.form.excludedMethods')}</span>
          {realPaymentMethods.length === 0 && (
            <p className="text-xs text-dark-400">
              {t('admin.raffles.form.methodsAfterCreate', {
                methods: form.excluded_payment_methods.join(', ') || '—',
              })}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {realPaymentMethods.map((method) => {
              const checked = form.excluded_payment_methods.includes(method);
              return (
                <label
                  key={method}
                  className="flex items-center gap-1.5 rounded-lg bg-dark-800 px-2 py-1 text-xs text-dark-200"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={locked('excluded_payment_methods')}
                    onChange={() =>
                      set(
                        'excluded_payment_methods',
                        checked
                          ? form.excluded_payment_methods.filter((m) => m !== method)
                          : [...form.excluded_payment_methods, method],
                      )
                    }
                  />
                  {method}
                </label>
              );
            })}
          </div>
        </div>
      </Section>
    </div>
  );
}
