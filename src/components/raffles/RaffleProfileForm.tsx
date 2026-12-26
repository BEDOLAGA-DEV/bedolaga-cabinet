import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  PROFILE_FIELDS,
  rafflesApi,
  type ContactChannel,
  type ProfileField,
  type UserRaffleProfile,
} from '@/api/raffles';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import { getApiErrorCode } from '@/utils/api-error';
import { raffleErrorMessage } from '@/utils/raffle';
import { RaffleHtml } from './RaffleHtml';
import axios from 'axios';

type Values = Partial<Record<ProfileField, string>>;

function initialValues(profile: UserRaffleProfile): Values {
  const out: Values = {};
  for (const field of PROFILE_FIELDS) out[field] = profile.values[field] ?? '';
  return out;
}

interface RaffleProfileFormProps {
  /** Розыгрыш, правила которого принимаются вместе с анкетой. */
  raffleId?: number;
  rulesAccepted?: boolean;
  onSaved?: () => void;
}

/** Анкета участника: поля из конфигурации розыгрышей, согласие на ПДн и с правилами. */
export function RaffleProfileForm({ raffleId, rulesAccepted, onSaved }: RaffleProfileFormProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const dialog = useNativeDialog();
  const { data: profile, isLoading } = useQuery({
    queryKey: ['raffle-profile'],
    queryFn: rafflesApi.getProfile,
  });

  const [values, setValues] = useState<Values>({});
  const [pdConsent, setPdConsent] = useState(false);
  const [acceptRules, setAcceptRules] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<string, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setValues(initialValues(profile));
    setPdConsent(Boolean(profile.pd_consent_at));
  }, [profile]);

  useEffect(() => {
    setAcceptRules(Boolean(rulesAccepted));
  }, [rulesAccepted]);

  const enabledFields = useMemo(
    () =>
      PROFILE_FIELDS.filter(
        (field) => field !== 'preferred_contact' && profile?.fields_config[field]?.enabled,
      ),
    [profile],
  );
  const preferredEnabled = Boolean(profile?.fields_config.preferred_contact?.enabled);
  // Текст согласия — общая юридическая страница; старый бэкенд отдавал его только в raffles_rules.
  const consentText =
    profile?.pd_consent_text ??
    profile?.raffles_rules.find((r) => r.raffle_id === raffleId)?.pd_consent_text ??
    profile?.raffles_rules.find((r) => r.pd_consent_text)?.pd_consent_text ??
    null;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['raffle-profile'] });
    queryClient.invalidateQueries({ queryKey: ['raffles'] });
    if (raffleId) {
      queryClient.invalidateQueries({ queryKey: ['raffle', raffleId] });
      queryClient.invalidateQueries({ queryKey: ['raffle-tickets', raffleId] });
    }
  };

  const save = useMutation({
    mutationFn: async () => {
      const payload: Partial<Record<ProfileField, string | null>> = {};
      for (const field of [
        ...enabledFields,
        ...(preferredEnabled ? ['preferred_contact' as const] : []),
      ]) {
        const value = (values[field] ?? '').trim();
        payload[field] = value || null;
      }
      const result = await rafflesApi.saveProfile({ values: payload, pd_consent: pdConsent });
      if (raffleId && acceptRules && !rulesAccepted) await rafflesApi.acceptRules(raffleId);
      return result;
    },
    onSuccess: () => {
      setSaved(true);
      invalidate();
      onSaved?.();
    },
    onError: (err) => {
      if (getApiErrorCode(err) === 'invalid_field' && axios.isAxiosError(err)) {
        const detail = err.response?.data?.detail as
          | { field?: string; reason?: string }
          | undefined;
        if (detail?.field) {
          setFieldErrors({
            [detail.field]: t(`raffle.profile.fieldError.${detail.reason ?? 'invalid'}`),
          });
          return;
        }
      }
      setFormError(raffleErrorMessage(err, t));
    },
  });

  const remove = useMutation({
    mutationFn: rafflesApi.deleteProfile,
    onSuccess: invalidate,
    onError: (err) => setFormError(raffleErrorMessage(err, t)),
  });

  if (isLoading || !profile) {
    return (
      <SkeletonGroup className="space-y-3">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-2/3" />
      </SkeletonGroup>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    setFormError(null);
    const errors: Partial<Record<string, string>> = {};
    for (const field of enabledFields) {
      if (profile.fields_config[field]?.required && !(values[field] ?? '').trim()) {
        errors[field] = t('raffle.profile.fieldError.required');
      }
    }
    if (!pdConsent) errors.pd_consent = t('raffle.profile.consentRequired');
    if (raffleId && !acceptRules) errors.rules = t('raffle.profile.rulesRequired');
    setFieldErrors(errors);
    if (Object.keys(errors).length === 0) save.mutate();
  };

  const confirmDelete = async () => {
    if (await dialog.confirm(t('raffle.profile.deleteConfirm'))) remove.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        {enabledFields.map((field) => (
          <label key={field} className="block">
            <span className="mb-1 block text-sm text-dark-200">
              {t(`raffle.profile.fields.${field}`)}
              {profile.fields_config[field]?.required && <span className="text-error-400"> *</span>}
            </span>
            <input
              className="input"
              name={field}
              value={values[field] ?? ''}
              inputMode={field === 'phone' || field === 'whatsapp' ? 'tel' : undefined}
              autoComplete={
                field === 'last_name'
                  ? 'family-name'
                  : field === 'first_name'
                    ? 'given-name'
                    : field === 'middle_name'
                      ? 'additional-name'
                      : field === 'phone'
                        ? 'tel'
                        : 'off'
              }
              placeholder={t(`raffle.profile.placeholders.${field}`)}
              onChange={(e) => setValues((v) => ({ ...v, [field]: e.target.value }))}
            />
            {fieldErrors[field] && (
              <span role="alert" className="mt-1 block text-xs text-error-400">
                {fieldErrors[field]}
              </span>
            )}
          </label>
        ))}
        {preferredEnabled && profile.contact_channels.length > 0 && (
          <label className="block">
            <span className="mb-1 block text-sm text-dark-200">
              {t('raffle.profile.fields.preferred_contact')}
            </span>
            <select
              className="input"
              value={values.preferred_contact ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, preferred_contact: e.target.value }))}
            >
              <option value="">{t('raffle.profile.noPreference')}</option>
              {profile.contact_channels.map((channel: ContactChannel) => (
                <option key={channel} value={channel}>
                  {t(`raffle.contact.${channel}`)}
                </option>
              ))}
            </select>
            {fieldErrors.preferred_contact && (
              <span role="alert" className="mt-1 block text-xs text-error-400">
                {fieldErrors.preferred_contact}
              </span>
            )}
          </label>
        )}
      </div>

      <div className="bc-step space-y-2.5 rounded-2xl p-4">
        {consentText ? (
          <RaffleHtml html={consentText} className="text-xs text-dark-300" />
        ) : (
          <p className="text-xs text-dark-300">{t('raffle.profile.consentDefault')}</p>
        )}
        <label className="flex items-start gap-2 text-sm text-dark-100">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={pdConsent}
            onChange={(e) => setPdConsent(e.target.checked)}
          />
          <span>{t('raffle.profile.consent')}</span>
        </label>
        {fieldErrors.pd_consent && (
          <p role="alert" className="text-xs text-error-400">
            {fieldErrors.pd_consent}
          </p>
        )}
        {raffleId != null && (
          <>
            <label className="flex items-start gap-2 text-sm text-dark-100">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={acceptRules}
                disabled={rulesAccepted}
                onChange={(e) => setAcceptRules(e.target.checked)}
              />
              <span>{t('raffle.profile.rules')}</span>
            </label>
            {fieldErrors.rules && (
              <p role="alert" className="text-xs text-error-400">
                {fieldErrors.rules}
              </p>
            )}
          </>
        )}
      </div>

      {formError && (
        <p role="alert" className="text-sm text-error-400">
          {formError}
        </p>
      )}
      {saved && !save.isPending && (
        <p role="status" className="text-sm text-success-400">
          {t('raffle.profile.saved')}
        </p>
      )}

      <div className="flex flex-wrap gap-2.5">
        <button
          type="submit"
          className="bc-btn-main inline-flex min-h-11 items-center justify-center rounded-full px-6 py-2 text-sm font-semibold transition-colors disabled:opacity-50"
          disabled={save.isPending}
        >
          {t('raffle.profile.save')}
        </button>
        {profile.exists && (
          <button
            type="button"
            className="btn-danger min-h-11 rounded-full px-5"
            disabled={remove.isPending}
            onClick={confirmDelete}
          >
            {t('raffle.profile.delete')}
          </button>
        )}
      </div>
    </form>
  );
}
