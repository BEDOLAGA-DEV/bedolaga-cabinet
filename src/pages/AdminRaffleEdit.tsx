import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  adminRafflesApi,
  type AdminPrize,
  type AdminRaffleDetail,
  type NotificationRule,
  type RaffleCreate,
} from '@/api/raffles';
import { AdminBackButton } from '@/components/admin/AdminBackButton';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { NotificationsEditor } from '@/components/raffles/admin/NotificationsEditor';
import { PrizesEditor } from '@/components/raffles/admin/PrizesEditor';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { RaffleSettingsForm } from '@/components/raffles/admin/RaffleSettingsForm';
import {
  emptyForm,
  formFromDetail,
  formToPayload,
  validateForm,
  type RaffleFormState,
} from '@/components/raffles/admin/raffleForm';
import { newThresholdRow, ThresholdsEditor } from '@/components/raffles/ThresholdsEditor';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import { usePermissionStore } from '@/store/permissions';
import { getApiErrorCode } from '@/utils/api-error';
import {
  diffFields,
  kopeksToRublesInput,
  parseThresholdRows,
  raffleErrorMessage,
  type ThresholdError,
  type ThresholdRow,
} from '@/utils/raffle';
import { cn } from '@/lib/utils';

type Tab = 'settings' | 'thresholds' | 'prizes' | 'notifications';
const TABS: Tab[] = ['settings', 'thresholds', 'prizes', 'notifications'];

function Feedback({ error, ok }: { error: string | null; ok: string | null }) {
  if (error)
    return (
      <p role="alert" className="text-sm text-error-400">
        {error}
      </p>
    );
  if (ok)
    return (
      <p role="status" className="text-sm text-success-400">
        {ok}
      </p>
    );
  return null;
}

function CreateRaffle() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<RaffleFormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => adminRafflesApi.create(formToPayload(form) as RaffleCreate),
    onSuccess: (detail) => {
      queryClient.invalidateQueries({ queryKey: ['admin-raffles'] });
      queryClient.setQueryData(['admin-raffle', detail.id], detail);
      navigate(`/admin/raffles/${detail.id}`, { replace: true });
    },
    onError: (err) => setError(raffleErrorMessage(err, t)),
  });
  const submit = () => {
    const invalid = validateForm(form);
    if (invalid) return setError(t(`admin.raffles.formError.${invalid}`));
    setError(null);
    create.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <AdminBackButton to="/admin/raffles" />
        <h1 className="text-xl font-bold text-dark-100">{t('admin.raffles.create')}</h1>
      </div>
      <RaffleSettingsForm form={form} onChange={setForm} status="draft" realPaymentMethods={[]} />
      <p className="text-xs text-dark-400">{t('admin.raffles.createHint')}</p>
      <Feedback error={error} ok={null} />
      <button type="button" className="btn-primary" disabled={create.isPending} onClick={submit}>
        {t('admin.raffles.createSubmit')}
      </button>
    </div>
  );
}

function thresholdRows(detail: AdminRaffleDetail): ThresholdRow[] {
  return detail.thresholds.map((th) =>
    newThresholdRow(kopeksToRublesInput(th.min_amount_kopeks), String(th.tickets)),
  );
}

function EditRaffle({ id }: { id: number }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const dialog = useNativeDialog();
  const canEdit = usePermissionStore((s) => s.hasPermission('raffle:edit'));
  const [tab, setTab] = useState<Tab>('settings');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const {
    data: detail,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['admin-raffle', id],
    queryFn: () => adminRafflesApi.get(id),
  });

  const [initial, setInitial] = useState<RaffleFormState | null>(null);
  const [form, setForm] = useState<RaffleFormState | null>(null);
  const [rows, setRows] = useState<ThresholdRow[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<string, ThresholdError>>({});
  const [prizes, setPrizes] = useState<AdminPrize[]>([]);
  const [rules, setRules] = useState<NotificationRule[]>([]);

  useEffect(() => {
    if (!detail) return;
    const f = formFromDetail(detail);
    setInitial(f);
    setForm(f);
    setRows(thresholdRows(detail));
    setRowErrors({});
    setPrizes(detail.prizes);
    setRules(detail.notification_rules);
  }, [detail]);

  const apply = (next: AdminRaffleDetail, message: string) => {
    queryClient.setQueryData(['admin-raffle', id], next);
    queryClient.invalidateQueries({ queryKey: ['admin-raffles'] });
    setError(null);
    setOk(message);
  };
  const fail = (err: unknown) => {
    setOk(null);
    setError(raffleErrorMessage(err, t));
    if (getApiErrorCode(err) === 'version_mismatch') refetch();
  };

  const saveSettings = useMutation({
    mutationFn: () => {
      if (!detail || !form || !initial) throw new Error('not loaded');
      const changes = diffFields(formToPayload(initial), formToPayload(form));
      // Дата без смещения читается в TZ розыгрыша: если TZ сменили, даты едут вместе с ним.
      if (changes.timezone) {
        const full = formToPayload(form);
        Object.assign(changes, {
          accrual_starts_at: full.accrual_starts_at,
          accrual_ends_at: full.accrual_ends_at,
          draw_at: full.draw_at,
        });
      }
      return adminRafflesApi.update(id, detail.version, changes);
    },
    onSuccess: (next) => apply(next, t('admin.raffles.saved')),
    onError: fail,
  });
  const saveThresholds = useMutation({
    mutationFn: (items: ReturnType<typeof parseThresholdRows>['items']) =>
      adminRafflesApi.putThresholds(id, items),
    onSuccess: (next) => apply(next, t('admin.raffles.saved')),
    onError: fail,
  });
  const savePrizes = useMutation({
    mutationFn: () => adminRafflesApi.putPrizes(id, prizes),
    onSuccess: (next) => apply(next, t('admin.raffles.saved')),
    onError: fail,
  });
  const saveRules = useMutation({
    mutationFn: () => adminRafflesApi.putNotifications(id, rules),
    onSuccess: (next) => apply(next, t('admin.raffles.saved')),
    onError: fail,
  });
  const transition = useMutation({
    mutationFn: (action: 'publish' | 'unpublish' | 'activate' | 'cancel') =>
      adminRafflesApi.transition(id, action),
    onSuccess: (next) => apply(next, t('admin.raffles.saved')),
    onError: fail,
  });
  const complete = useMutation({
    mutationFn: () => adminRafflesApi.complete(id, detail?.carry_over_target_id ?? null),
    onSuccess: (result) => {
      refetch();
      queryClient.invalidateQueries({ queryKey: ['admin-raffles'] });
      setError(null);
      setOk(t('admin.raffles.completed', { moved: result.moved, burned: result.burned }));
    },
    onError: fail,
  });

  if (isLoading || (!form && !isError)) {
    return (
      <SkeletonGroup className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton variant="card" className="h-96" />
      </SkeletonGroup>
    );
  }
  if (isError || !detail || !form) {
    return (
      <div role="alert" className="space-y-3">
        <p className="text-error-400">{t('admin.raffles.loadFailed')}</p>
        <button type="button" className="btn-secondary" onClick={() => refetch()}>
          {t('common.retry')}
        </button>
      </div>
    );
  }

  const status = detail.status;
  const earlyStage = status === 'draft' || status === 'active';
  const ask = async (key: string, run: () => void) => {
    if (await dialog.confirm(t(key))) run();
  };
  const submitThresholds = () => {
    const parsed = parseThresholdRows(rows);
    setRowErrors(parsed.errors);
    if (Object.keys(parsed.errors).length === 0) saveThresholds.mutate(parsed.items);
  };
  const submitSettings = () => {
    const invalid = validateForm(form);
    if (invalid) {
      setOk(null);
      return setError(t(`admin.raffles.formError.${invalid}`));
    }
    saveSettings.mutate();
  };

  return (
    <div className="space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={detail.title}
        status={status}
        published={detail.is_published}
      />

      <PermissionGate permission="raffle:edit">
        <div className="flex flex-wrap gap-2">
          {status !== 'cancelled' && (
            <button
              type="button"
              className="btn-secondary"
              disabled={transition.isPending}
              onClick={() => transition.mutate(detail.is_published ? 'unpublish' : 'publish')}
            >
              {t(
                detail.is_published
                  ? 'admin.raffles.actions.unpublish'
                  : 'admin.raffles.actions.publish',
              )}
            </button>
          )}
          {status === 'draft' && (
            <button
              type="button"
              className="btn-primary"
              disabled={transition.isPending}
              onClick={() =>
                ask('admin.raffles.confirm.activate', () => transition.mutate('activate'))
              }
            >
              {t('admin.raffles.actions.activate')}
            </button>
          )}
          {status === 'frozen' && (
            <button
              type="button"
              className="btn-primary"
              disabled={complete.isPending}
              onClick={() => ask('admin.raffles.confirm.complete', () => complete.mutate())}
            >
              {t('admin.raffles.actions.complete')}
            </button>
          )}
          {(status === 'draft' || status === 'active' || status === 'frozen') && (
            <button
              type="button"
              className="btn-danger"
              disabled={transition.isPending}
              onClick={() => ask('admin.raffles.confirm.cancel', () => transition.mutate('cancel'))}
            >
              {t('admin.raffles.actions.cancel')}
            </button>
          )}
        </div>
      </PermissionGate>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          [t('admin.raffles.counters.participants'), detail.counters.participants],
          [t('admin.raffles.counters.tickets'), detail.counters.tickets_total],
          [t('admin.raffles.counters.late'), detail.counters.late_awards],
          [t('admin.raffles.counters.redraw'), detail.counters.needs_redraw],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl bg-dark-800/60 p-3">
            <div className="text-xs text-dark-400">{label}</div>
            <div className="text-lg font-semibold text-dark-50">{value}</div>
          </div>
        ))}
      </div>

      <div className="flex gap-1 overflow-x-auto" role="tablist">
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              setTab(key);
              setError(null);
              setOk(null);
            }}
            className={cn(
              'whitespace-nowrap rounded-xl px-3 py-1.5 text-sm',
              tab === key ? 'bg-dark-600 text-dark-50' : 'bg-dark-800 text-dark-300',
            )}
          >
            {t(`admin.raffles.editTabs.${key}`)}
          </button>
        ))}
      </div>

      {tab === 'settings' && (
        <>
          <RaffleSettingsForm
            form={form}
            onChange={setForm}
            status={status}
            raffleId={id}
            bannerUrl={detail.banner_url}
            realPaymentMethods={detail.real_payment_methods}
            readOnly={!canEdit}
          />
          {canEdit && (
            <button
              type="button"
              className="btn-primary"
              disabled={saveSettings.isPending}
              onClick={submitSettings}
            >
              {t('common.save')}
            </button>
          )}
        </>
      )}

      {tab === 'thresholds' && (
        <section className="space-y-3">
          <p className="text-sm text-dark-300">{t('admin.raffles.thresholds.hint')}</p>
          <ThresholdsEditor
            rows={rows}
            onChange={setRows}
            errors={rowErrors}
            disabled={!canEdit || !earlyStage}
          />
          {canEdit && earlyStage && (
            <button
              type="button"
              className="btn-primary"
              disabled={saveThresholds.isPending}
              onClick={submitThresholds}
            >
              {t('common.save')}
            </button>
          )}
        </section>
      )}

      {tab === 'prizes' && (
        <section className="space-y-3">
          <PrizesEditor
            prizes={prizes}
            onChange={setPrizes}
            textsOnly={!earlyStage}
            readOnly={!canEdit}
          />
          {canEdit && (
            <button
              type="button"
              className="btn-primary"
              disabled={savePrizes.isPending}
              onClick={() => savePrizes.mutate()}
            >
              {t('common.save')}
            </button>
          )}
        </section>
      )}

      {tab === 'notifications' && (
        <section className="space-y-3">
          <NotificationsEditor
            raffleId={id}
            rules={rules}
            onChange={setRules}
            readOnly={!canEdit}
          />
          {canEdit && (
            <button
              type="button"
              className="btn-primary"
              disabled={saveRules.isPending}
              onClick={() => saveRules.mutate()}
            >
              {t('common.save')}
            </button>
          )}
        </section>
      )}

      <Feedback error={error} ok={ok} />
    </div>
  );
}

export default function AdminRaffleEdit() {
  const { id } = useParams();
  const numeric = Number(id);
  if (!id || !Number.isFinite(numeric)) return <CreateRaffle />;
  return <EditRaffle id={numeric} />;
}
