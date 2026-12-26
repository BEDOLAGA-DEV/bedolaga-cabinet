import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  adminRafflesApi,
  type AdminPrize,
  type AdminRaffleDetail,
  type NotificationRule,
  type RaffleCreate,
} from '@/api/raffles';
import { IconTabs } from '@/components/admin/IconTabs';
import { PermissionGate } from '@/components/auth/PermissionGate';
import {
  BellIcon,
  ClockIcon,
  SettingsIcon,
  TicketIcon,
  TrophyIcon,
  UsersIcon,
} from '@/components/icons';
import { NotificationsEditor } from '@/components/raffles/admin/NotificationsEditor';
import { PrizesEditor } from '@/components/raffles/admin/PrizesEditor';
import { RaffleAdminNotices } from '@/components/raffles/admin/RaffleAdminNotices';
import { RafflePublishButton } from '@/components/raffles/admin/RafflePublishButton';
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
import { LoadError, Message, PageHeader, Section } from '@/components/raffles/admin/ui';
import { StatCard } from '@/components/stats';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import { usePermissionStore } from '@/store/permissions';
import { getApiErrorCode } from '@/utils/api-error';
import {
  completionMessage,
  diffFields,
  kopeksToRublesInput,
  parseThresholdRows,
  raffleErrorMessage,
  type ThresholdError,
  type ThresholdRow,
} from '@/utils/raffle';

type Tab = 'settings' | 'thresholds' | 'prizes' | 'notifications';
const TABS: { value: Tab; icon: typeof TicketIcon }[] = [
  { value: 'settings', icon: SettingsIcon },
  { value: 'thresholds', icon: TicketIcon },
  { value: 'prizes', icon: TrophyIcon },
  { value: 'notifications', icon: BellIcon },
];

function Feedback({ error, ok }: { error: string | null; ok: string | null }) {
  if (error) return <Message ok={false}>{error}</Message>;
  if (ok) return <Message ok>{ok}</Message>;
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
      // Без порогов билеты не начисляются: ведём сразу к ним.
      navigate(`/admin/raffles/${detail.id}`, { replace: true, state: { tab: 'thresholds' } });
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
    <div className="mx-auto max-w-3xl animate-fade-in space-y-6">
      <PageHeader
        title={t('admin.raffles.create')}
        subtitle={t('admin.raffles.createHint')}
        backTo="/admin/raffles"
      />
      <RaffleSettingsForm form={form} onChange={setForm} status="draft" realPaymentMethods={[]} />
      <Feedback error={error} ok={null} />
      <div className="flex gap-3">
        <button
          type="button"
          className="btn-secondary flex-1"
          onClick={() => navigate('/admin/raffles')}
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          className="btn-primary flex-1"
          disabled={create.isPending}
          onClick={submit}
        >
          {t('admin.raffles.createSubmit')}
        </button>
      </div>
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
  const location = useLocation();
  const canEdit = usePermissionStore((s) => s.hasPermission('raffle:edit'));
  const [tab, setTab] = useState<Tab>(() => {
    const wanted = (location.state as { tab?: Tab } | null)?.tab;
    return wanted && TABS.some((tab) => tab.value === wanted) ? wanted : 'settings';
  });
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
    mutationFn: (action: 'activate' | 'cancel') => adminRafflesApi.transition(id, action),
    onSuccess: (next) => apply(next, t('admin.raffles.saved')),
    onError: fail,
  });
  const complete = useMutation({
    mutationFn: () => adminRafflesApi.complete(id, detail?.carry_over_target_id ?? null),
    onSuccess: (result) => {
      refetch();
      queryClient.invalidateQueries({ queryKey: ['admin-raffles'] });
      setError(null);
      setOk(completionMessage(result, t));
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
    return <LoadError onRetry={() => refetch()} />;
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
    <div className="animate-fade-in space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={detail.title}
        status={status}
        published={detail.is_published}
      />

      <PermissionGate permission="raffle:edit">
        <div className="flex flex-wrap gap-3 [&>button]:flex-1 sm:[&>button]:flex-none [&>.btn-danger]:basis-full sm:[&>.btn-danger]:basis-auto">
          {status !== 'cancelled' && (
            <RafflePublishButton
              raffle={detail}
              disabled={transition.isPending}
              onDone={(next) => apply(next, t('admin.raffles.saved'))}
              onError={fail}
            />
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

      <RaffleAdminNotices raffle={detail} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label={t('admin.raffles.counters.participants')}
          value={detail.counters.participants}
          icon={<UsersIcon className="h-5 w-5" />}
        />
        <StatCard
          label={t('admin.raffles.counters.tickets')}
          value={detail.counters.tickets_total}
          icon={<TicketIcon className="h-5 w-5" />}
          tone="accent"
        />
        <StatCard
          label={t('admin.raffles.counters.late')}
          value={detail.counters.late_awards}
          icon={<ClockIcon className="h-5 w-5" />}
          tone={detail.counters.late_awards > 0 ? 'warning' : 'neutral'}
        />
        <StatCard
          label={t('admin.raffles.counters.redraw')}
          value={detail.counters.needs_redraw}
          icon={<TrophyIcon className="h-5 w-5" />}
          tone={detail.counters.needs_redraw > 0 ? 'error' : 'neutral'}
        />
      </div>

      <IconTabs
        label={t('admin.raffles.tabs.settings')}
        value={tab}
        tabs={TABS.map(({ value, icon }) => ({
          value,
          icon,
          label: t(`admin.raffles.editTabs.${value}`),
        }))}
        onChange={(key) => {
          setTab(key);
          setError(null);
          setOk(null);
        }}
      />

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
              className="btn-primary w-full sm:w-auto"
              disabled={saveSettings.isPending}
              onClick={submitSettings}
            >
              {t('common.save')}
            </button>
          )}
        </>
      )}

      {tab === 'thresholds' && (
        <Section title={t('admin.raffles.thresholds.title')}>
          <p className="text-sm text-dark-400">{t('admin.raffles.thresholds.hint')}</p>
          <ThresholdsEditor
            rows={rows}
            onChange={setRows}
            errors={rowErrors}
            disabled={!canEdit || !earlyStage}
          />
          {canEdit && earlyStage && (
            <button
              type="button"
              className="btn-primary w-full sm:w-auto"
              disabled={saveThresholds.isPending}
              onClick={submitThresholds}
            >
              {t('common.save')}
            </button>
          )}
        </Section>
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
              className="btn-primary w-full sm:w-auto"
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
              className="btn-primary w-full sm:w-auto"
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
