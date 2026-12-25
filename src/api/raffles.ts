import apiClient from './client';

/**
 * Розыгрыши: пользовательский раздел, админка и эфирная панель.
 * Контракт — app/cabinet/routes/raffles.py и admin_raffles.py бэкенда.
 * Деньги — целые копейки (₽), время — ISO в UTC.
 */

export type RaffleStatus = 'draft' | 'active' | 'frozen' | 'completed' | 'cancelled';
export type TicketStatus = 'active' | 'pending_profile' | 'won' | 'burned' | 'annulled' | 'carried';
export type ProfileMode = 'none' | 'before_draw' | 'at_handover';
export type CarryOverMode = 'burn' | 'carry';
export type ContactChannel = 'telegram' | 'whatsapp' | 'phone';
export type HandoverStatus = 'pending' | 'contacted' | 'handed_over' | 'refused';
export type NotificationEventKey =
  | 'tickets_accrued'
  | 'reminder'
  | 'numbers_assigned'
  | 'winner'
  | 'ticket_annulled'
  | 'profile_missing';
export type ExportKind = 'participants' | 'tickets' | 'accruals' | 'winners';
export type LookupResult =
  | 'found'
  | 'out_of_range'
  | 'not_a_number'
  | 'excluded'
  | 'ticket_already_won'
  | 'owner_already_won'
  | 'owner_deleted'
  | 'not_frozen';

export const PROFILE_FIELDS = [
  'last_name',
  'first_name',
  'middle_name',
  'phone',
  'telegram_username',
  'whatsapp',
  'preferred_contact',
] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];

/** Языки текстов розыгрыша на бэкенде (у кабинета своих локалей меньше). */
export const RAFFLE_TEXT_LANGS = ['ru', 'en', 'ua', 'zh', 'fa'] as const;
export type RaffleTextLang = (typeof RAFFLE_TEXT_LANGS)[number];
export type I18nText = Partial<Record<string, string>>;

export interface TicketSummary {
  total: number;
  active: number;
  pending_profile: number;
  won: number;
}

export interface RaffleThreshold {
  min_amount_kopeks: number;
  tickets: number;
}

export interface ProfileFieldFlags {
  enabled: boolean;
  required: boolean;
}

// --- Пользователь ---------------------------------------------------------------

/** Баннер на главной: ближайший по `draw_at` опубликованный active/frozen (тот же, что `active_id`). */
export interface RaffleBanner {
  id: number;
  title: string;
  status: RaffleStatus;
  banner_url: string | null;
  accrual_ends_at: string;
  draw_at: string;
  stream_url: string | null;
  my_tickets: TicketSummary;
}

export interface RaffleSummary {
  enabled: boolean;
  has_visible: boolean;
  active_id: number | null;
  /** Нет у старого бэкенда — читать как `null`. */
  banner?: RaffleBanner | null;
}

export interface RaffleListItem {
  id: number;
  title: string;
  status: RaffleStatus;
  banner_url: string | null;
  accrual_starts_at: string;
  accrual_ends_at: string;
  draw_at: string;
  my_tickets: TicketSummary;
}

export interface RaffleUserProfileBlock {
  mode: ProfileMode;
  required: boolean;
  complete: boolean;
  missing_fields: string[];
  pd_consent: boolean;
  rules_accepted: boolean;
}

export interface RaffleCard {
  id: number;
  title: string;
  description_html: string | null;
  rules_html: string | null;
  banner_url: string | null;
  prizes: { title: string; description: string | null; quantity: number }[];
  thresholds: RaffleThreshold[];
  /** Лимит билетов на участника; нет у старого бэкенда. */
  max_tickets_per_user?: number | null;
  accrual_starts_at: string;
  accrual_ends_at: string;
  draw_at: string;
  timezone: string;
  stream_url: string | null;
  status: RaffleStatus;
  profile: RaffleUserProfileBlock;
  snapshot_hash: string | null;
  frozen_entries_count: number | null;
  numbers_published: boolean;
  my_tickets_summary: TicketSummary;
}

export interface UserTicket {
  public_code: string;
  live_number: number | null;
  issued_at: string;
  expires_at: string | null;
  carry_over: boolean;
  status: TicketStatus;
}

export interface UserTicketsResponse {
  total: number;
  by_status: Partial<Record<TicketStatus, number>>;
  page: number;
  limit: number;
  items: UserTicket[];
  snapshot_hash: string | null;
}

export interface PublishedNumber {
  live_number: number;
  public_code: string;
  excluded: boolean;
}

export interface PublishedNumbersResponse {
  raffle_id: number;
  snapshot_hash: string | null;
  items: PublishedNumber[];
}

/** Публичная страница «эфирный номер → код» (без входа). Без ПДн и внутренних id. */
export interface PublicNumbersResponse extends PublishedNumbersResponse {
  title: string;
  draw_at: string;
  completed_at: string | null;
  total: number;
}

export interface RaffleRulesConsent {
  raffle_id: number;
  title: string;
  accepted_at: string | null;
  pd_consent_text: string | null;
}

export interface UserRaffleProfile {
  fields_config: Partial<Record<ProfileField, ProfileFieldFlags>>;
  contact_channels: ContactChannel[];
  values: Partial<Record<ProfileField, string | null>>;
  exists: boolean;
  pd_consent_at: string | null;
  /** HTML юридической страницы согласия на языке пользователя; null — текст из локали кабинета. */
  pd_consent_text?: string | null;
  /** `pd_consent_text` внутри — устаревшая копия верхнего поля. */
  raffles_rules: RaffleRulesConsent[];
}

export interface UserProfileUpdate {
  values: Partial<Record<ProfileField, string | null>>;
  pd_consent: boolean;
}

export const rafflesApi = {
  getSummary: async (): Promise<RaffleSummary> => {
    const response = await apiClient.get<RaffleSummary>('/cabinet/raffles/summary');
    return response.data;
  },

  list: async (): Promise<RaffleListItem[]> => {
    const response = await apiClient.get<RaffleListItem[]>('/cabinet/raffles');
    return response.data;
  },

  get: async (id: number): Promise<RaffleCard> => {
    const response = await apiClient.get<RaffleCard>(`/cabinet/raffles/${id}`);
    return response.data;
  },

  getTickets: async (id: number, page = 1, limit = 20): Promise<UserTicketsResponse> => {
    const response = await apiClient.get<UserTicketsResponse>(`/cabinet/raffles/${id}/tickets`, {
      params: { page, limit },
    });
    return response.data;
  },

  getNumbers: async (id: number): Promise<PublishedNumbersResponse> => {
    const response = await apiClient.get<PublishedNumbersResponse>(
      `/cabinet/raffles/${id}/numbers`,
    );
    return response.data;
  },

  getProfile: async (): Promise<UserRaffleProfile> => {
    const response = await apiClient.get<UserRaffleProfile>('/cabinet/raffles/profile');
    return response.data;
  },

  saveProfile: async (data: UserProfileUpdate): Promise<UserRaffleProfile> => {
    const response = await apiClient.put<UserRaffleProfile>('/cabinet/raffles/profile', data);
    return response.data;
  },

  deleteProfile: async (): Promise<void> => {
    await apiClient.delete('/cabinet/raffles/profile');
  },

  acceptRules: async (id: number): Promise<{ accepted_at: string }> => {
    const response = await apiClient.post<{ accepted_at: string }>(
      `/cabinet/raffles/${id}/accept-rules`,
    );
    return response.data;
  },

  /** Без входа (префикс в AUTH_ENDPOINTS клиента); 404 numbers_not_published, 429 rate_limited. */
  getPublicNumbers: async (id: number, lang?: string): Promise<PublicNumbersResponse> => {
    const response = await apiClient.get<PublicNumbersResponse>(
      `/cabinet/raffles/public/${id}/numbers`,
      { params: lang ? { lang } : undefined },
    );
    return response.data;
  },
};

// --- Админ ----------------------------------------------------------------------

export interface TicketsByStatus {
  [status: string]: number;
}

export interface AdminRaffleBrief {
  id: number;
  title: string;
  status: RaffleStatus;
  is_published: boolean;
  accrual_starts_at: string;
  accrual_ends_at: string;
  draw_at: string;
  timezone: string;
  frozen_entries_count: number | null;
  completed_at: string | null;
  participants_count?: number;
  tickets_by_status?: TicketsByStatus;
  tickets_total?: number;
  late_awards_count?: number;
  needs_redraw_count?: number;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminHistoryWinner {
  id: number;
  prize_id: number;
  prize_title: string | null;
  slot_no: number;
  live_number: number;
  handover_status: HandoverStatus;
}

export interface AdminHistoryItem extends AdminRaffleBrief {
  snapshot_hash: string | null;
  winners: AdminHistoryWinner[];
}

export interface AdminPrize {
  id?: number;
  position?: number;
  title_i18n: I18nText;
  description_i18n?: I18nText | null;
  quantity: number;
}

export interface NotificationRule {
  id?: number;
  event_key: NotificationEventKey;
  offset_days: number;
  send_time: string | null;
  enabled: boolean;
  channel_telegram: boolean;
  channel_email: boolean;
  text_i18n: I18nText | null;
}

/** Поля create/PATCH. Даты — `YYYY-MM-DDTHH:mm` без смещения: сервер читает их в TZ розыгрыша. */
export interface RaffleWriteFields {
  title_i18n?: I18nText;
  description_i18n?: I18nText;
  rules_i18n?: I18nText;
  // pd_consent_text_i18n удалено (схема extra='forbid' → 422): текст согласия — юридическая страница.
  banner_media_path?: string | null;
  accrual_starts_at?: string;
  accrual_ends_at?: string;
  draw_at?: string;
  stream_url?: string | null;
  timezone?: string;
  profile_mode?: ProfileMode;
  profile_fields?: Partial<Record<ProfileField, ProfileFieldFlags>>;
  one_prize_per_user?: boolean;
  carry_over_mode?: CarryOverMode;
  winner_carry_over_mode?: CarryOverMode;
  carry_over_target_id?: number | null;
  excluded_payment_methods?: string[];
  exclude_admins?: boolean;
  auto_freeze_minutes_before_draw?: number | null;
  publish_numbers_after_draw?: boolean;
  /** Автосписания провайдеров дают билеты. Меняется в draft/active. */
  count_recurrent_payments?: boolean;
  /** Лимит билетов на участника, 1…1 000 000; null — без лимита (в PATCH — снять лимит). */
  max_tickets_per_user?: number | null;
}

export interface RaffleCreate extends RaffleWriteFields {
  title_i18n: I18nText;
  accrual_starts_at: string;
  accrual_ends_at: string;
  draw_at: string;
}

export interface AccrualGap {
  starts_at: string;
  ends_at: string;
}

/** Тело `409 catch_up_choice_required` при обратной публикации. */
export interface CatchUpChoiceRequired {
  code: 'catch_up_choice_required';
  missed_payments: number;
  paused_from: string;
  paused_until: string;
}

export type ExportFormat = 'csv' | 'xlsx';

export interface AdminRaffleDetail {
  id: number;
  version: number;
  status: RaffleStatus;
  is_published: boolean;
  title: string;
  title_i18n: I18nText;
  description_i18n: I18nText;
  rules_i18n: I18nText;
  banner_media_path: string | null;
  banner_url: string | null;
  accrual_starts_at: string;
  accrual_ends_at: string;
  draw_at: string;
  stream_url: string | null;
  timezone: string;
  profile_mode: ProfileMode;
  profile_fields: Partial<Record<ProfileField, ProfileFieldFlags>>;
  one_prize_per_user: boolean;
  carry_over_mode: CarryOverMode;
  winner_carry_over_mode: CarryOverMode;
  carry_over_target_id: number | null;
  excluded_payment_methods: string[];
  exclude_admins: boolean;
  auto_freeze_minutes_before_draw: number | null;
  publish_numbers_after_draw: boolean;
  count_recurrent_payments: boolean;
  max_tickets_per_user: number | null;
  /** Когда сняли с публикации; null — опубликован или ни разу не снимался. */
  unpublished_at: string | null;
  /** Только у снятого с публикации активного: сколько платежей окна выключения не учтено (верхняя оценка). */
  missed_while_unpublished: number | null;
  /** Окна [starts_at, ends_at), за которые билеты не начисляются. */
  accrual_gaps: AccrualGap[];
  /** false — ключи шифрования анкет не загрузились (сбой чтения БД). Ключ бот создаёт сам. */
  pii_encryption_ready: boolean;
  frozen_at: string | null;
  frozen_by_user_id: number | null;
  snapshot_hash: string | null;
  frozen_entries_count: number | null;
  completed_at: string | null;
  created_by_user_id: number | null;
  created_at: string | null;
  updated_at: string | null;
  thresholds: RaffleThreshold[];
  prizes: AdminPrize[];
  notification_rules: NotificationRule[];
  counters: {
    participants: number;
    tickets_by_status: TicketsByStatus;
    tickets_total: number;
    late_awards: number;
    needs_redraw: number;
  };
  real_payment_methods: string[];
}

export interface ParticipantProfile {
  last_name: string | null;
  first_name: string | null;
  middle_name: string | null;
  phone: string | null;
  telegram_username: string | null;
  whatsapp: string | null;
  preferred_contact: ContactChannel | null;
  pd_consent_at: string | null;
}

export interface ContactLinks {
  telegram?: string | null;
  whatsapp?: string | null;
  phone?: string | null;
}

export interface AdminParticipant {
  user_id: number;
  display_name: string | null;
  tickets_total: number;
  tickets_by_status: TicketsByStatus;
  awarded_amount_kopeks: number;
  has_profile: boolean;
  profile_url: string;
  username?: string | null;
  profile?: ParticipantProfile | null;
  contact_links?: ContactLinks;
}

export interface ParticipantsResponse extends Paged<AdminParticipant> {
  include_pii: boolean;
}

export interface ParticipantFilters {
  q?: string;
  status?: TicketStatus;
  has_profile?: boolean;
  page?: number;
  limit?: number;
}

export interface AdminAward {
  id: number;
  user_id: number;
  source_kind: 'transaction' | 'guest_gift';
  source_key: string;
  transaction_id: number | null;
  guest_purchase_id: number | null;
  payment_method: string | null;
  amount_kopeks: number;
  paid_at: string | null;
  threshold_min_kopeks: number | null;
  tickets_count: number;
  status: 'active' | 'annulled' | 'late';
  annulled_at: string | null;
  annul_reason: string | null;
  created_at: string | null;
}

export interface AnnulResponse {
  awards_annulled: number;
  tickets_annulled: number;
  winners_revoked: number[];
}

export interface RaffleStats {
  raffle_id: number;
  participants_count: number;
  tickets_by_status: TicketsByStatus;
  tickets_total: number;
  real_payments_total_kopeks: number;
  real_payments_count: number;
  awarded_amount_kopeks: number;
  awards_by_status: Record<string, { count: number; amount_kopeks: number }>;
  by_method: { payment_method: string; count: number; amount_kopeks: number }[];
  daily: { date: string; awards: number; tickets: number; amount_kopeks: number }[];
}

export interface AdminWinner {
  id: number;
  prize_id: number;
  prize_title: string | null;
  slot_no: number;
  live_number: number;
  public_code: string | null;
  user_id: number;
  display_name: string | null;
  status: 'confirmed' | 'revoked';
  revoked_reason: string | null;
  needs_redraw: boolean;
  fixed_at: string | null;
  fixed_by_user_id: number | null;
  revoked_at: string | null;
  handover_status: HandoverStatus;
  handover_note: string | null;
  handed_over_at: string | null;
  has_profile: boolean;
  profile_missing: boolean;
  handed_over_but_refunded: boolean;
  profile?: ParticipantProfile | null;
  contact_links?: ContactLinks;
}

export interface DrawEvent {
  id: number;
  actor_user_id: number | null;
  action: string;
  input_raw: string | null;
  live_number: number | null;
  result: string | null;
  ticket_id: number | null;
  winner_id: number | null;
  prize_id: number | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  created_at: string;
  prev_hash: string | null;
  hash: string;
}

export interface FreezeResponse {
  raffle_id: number;
  entries_count: number;
  snapshot_hash: string;
  excluded_users: number;
  reconciled: number;
}

// --- Эфир -----------------------------------------------------------------------

export interface LiveSlot {
  slot_no: number;
  winner_id: number | null;
  live_number: number | null;
  needs_redraw: boolean;
}

export interface LivePrize {
  id: number;
  title: string;
  quantity: number;
  slots: LiveSlot[];
}

export interface LiveState {
  raffle_id: number;
  title: string;
  status: RaffleStatus;
  draw_at: string;
  stream_url: string | null;
  total_entries: number;
  range: { min: number; max: number };
  excluded_numbers: number[];
  snapshot_hash: string | null;
  one_prize_per_user: boolean;
  prizes: LivePrize[];
}

export interface LiveLookup {
  lookup_id: number;
  input_normalized: string | null;
  live_number: number | null;
  result: LookupResult;
  card: { live_number: number; public_code: string } | null;
}

export interface LiveWinner {
  winner_id: number;
  prize_id: number;
  slot_no: number;
  live_number: number;
}

export interface LiveContacts {
  lookup_id: number;
  live_number: number;
  has_profile: boolean;
  profile: ParticipantProfile | null;
  preferred_contact: ContactChannel | null;
  contact_links: ContactLinks;
}

const ADMIN = '/cabinet/admin/raffles';

export const adminRafflesApi = {
  list: async (params: { status?: RaffleStatus; page?: number; limit?: number } = {}) => {
    const response = await apiClient.get<Paged<AdminRaffleBrief>>(ADMIN, { params });
    return response.data;
  },

  history: async (page = 1, limit = 20) => {
    const response = await apiClient.get<Paged<AdminHistoryItem>>(`${ADMIN}/history`, {
      params: { page, limit },
    });
    return response.data;
  },

  get: async (id: number) => {
    const response = await apiClient.get<AdminRaffleDetail>(`${ADMIN}/${id}`);
    return response.data;
  },

  create: async (data: RaffleCreate) => {
    const response = await apiClient.post<AdminRaffleDetail>(ADMIN, data);
    return response.data;
  },

  /** PATCH: только изменённые поля + `version` из карточки. */
  update: async (id: number, version: number, data: RaffleWriteFields) => {
    const response = await apiClient.patch<AdminRaffleDetail>(`${ADMIN}/${id}`, {
      ...data,
      version,
    });
    return response.data;
  },

  transition: async (id: number, action: 'publish' | 'unpublish' | 'activate' | 'cancel') => {
    const response = await apiClient.post<AdminRaffleDetail>(`${ADMIN}/${id}/${action}`);
    return response.data;
  },

  /**
   * Публикация. Без `catchUpMissed` — тело не отправляется: если за время выключения
   * были платежи, сервер ответит `409 catch_up_choice_required`, и запрос повторяют с выбором.
   */
  publish: async (id: number, catchUpMissed?: boolean) => {
    const response =
      catchUpMissed === undefined
        ? await apiClient.post<AdminRaffleDetail>(`${ADMIN}/${id}/publish`)
        : await apiClient.post<AdminRaffleDetail>(`${ADMIN}/${id}/publish`, {
            catch_up_missed: catchUpMissed,
          });
    return response.data;
  },

  complete: async (id: number, carryOverTargetId?: number | null) => {
    const response = await apiClient.post<{
      raffle_id: number;
      status: 'completed';
      moved: number;
      /** Всего сгорело, включая `burned_over_cap`. */
      burned: number;
      /** Из `burned`: не влезли в лимит билетов целевого розыгрыша. Нет у старого бэкенда. */
      burned_over_cap?: number;
    }>(`${ADMIN}/${id}/complete`, { carry_over_target_id: carryOverTargetId ?? null });
    return response.data;
  },

  uploadBanner: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    const response = await apiClient.post<{ banner_media_path: string; url: string }>(
      `${ADMIN}/media/upload`,
      form,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    return response.data;
  },

  putThresholds: async (id: number, items: RaffleThreshold[]) => {
    const response = await apiClient.put<AdminRaffleDetail>(`${ADMIN}/${id}/thresholds`, {
      items,
    });
    return response.data;
  },

  putPrizes: async (id: number, items: AdminPrize[]) => {
    const response = await apiClient.put<AdminRaffleDetail>(`${ADMIN}/${id}/prizes`, {
      items: items.map((p) => ({
        ...(p.id != null && { id: p.id }),
        title_i18n: p.title_i18n,
        description_i18n: p.description_i18n ?? null,
        quantity: p.quantity,
      })),
    });
    return response.data;
  },

  putNotifications: async (id: number, items: NotificationRule[]) => {
    const response = await apiClient.put<AdminRaffleDetail>(`${ADMIN}/${id}/notifications`, {
      items: items.map((r) => ({
        event_key: r.event_key,
        offset_days: r.offset_days,
        send_time: r.send_time,
        enabled: r.enabled,
        channel_telegram: r.channel_telegram,
        channel_email: r.channel_email,
        text_i18n: r.text_i18n,
      })),
    });
    return response.data;
  },

  testNotification: async (id: number, eventKey: NotificationEventKey, offsetDays = 0) => {
    const response = await apiClient.post<Record<string, string>>(
      `${ADMIN}/${id}/notifications/test`,
      { event_key: eventKey, offset_days: offsetDays },
    );
    return response.data;
  },

  participants: async (id: number, filters: ParticipantFilters = {}) => {
    const response = await apiClient.get<ParticipantsResponse>(`${ADMIN}/${id}/participants`, {
      params: filters,
    });
    return response.data;
  },

  accruals: async (
    id: number,
    params: { status?: string; user_id?: number; page?: number; limit?: number } = {},
  ) => {
    const response = await apiClient.get<Paged<AdminAward>>(`${ADMIN}/${id}/accruals`, {
      params,
    });
    return response.data;
  },

  annulAccrual: async (
    id: number,
    awardId: number,
    reason: 'admin' | 'payment_refund' | 'payment_disputed' = 'admin',
  ) => {
    const response = await apiClient.post<AnnulResponse>(
      `${ADMIN}/${id}/accruals/${awardId}/annul`,
      { reason },
    );
    return response.data;
  },

  stats: async (id: number) => {
    const response = await apiClient.get<RaffleStats>(`${ADMIN}/${id}/stats`);
    return response.data;
  },

  /** Выгрузка CSV или XLSX (право raffle:pii, журналируется). */
  exportFile: async (id: number, kind: ExportKind, format: ExportFormat): Promise<Blob> => {
    const response = await apiClient.get(`${ADMIN}/${id}/export`, {
      params: { kind, format },
      responseType: 'blob',
    });
    return response.data as Blob;
  },

  freeze: async (id: number) => {
    const response = await apiClient.post<FreezeResponse>(`${ADMIN}/${id}/freeze`);
    return response.data;
  },

  unfreeze: async (id: number) => {
    const response = await apiClient.post<AdminRaffleDetail>(`${ADMIN}/${id}/unfreeze`);
    return response.data;
  },

  winners: async (id: number) => {
    const response = await apiClient.get<{ items: AdminWinner[]; include_pii: boolean }>(
      `${ADMIN}/${id}/winners`,
    );
    return response.data;
  },

  setHandover: async (id: number, winnerId: number, status: HandoverStatus, note?: string) => {
    const response = await apiClient.patch<{
      winner_id: number;
      handover_status: HandoverStatus;
      handover_note: string | null;
      handed_over_at: string | null;
    }>(`${ADMIN}/${id}/winners/${winnerId}/handover`, {
      handover_status: status,
      note: note ?? null,
    });
    return response.data;
  },

  drawLog: async (id: number, page = 1, limit = 100) => {
    const response = await apiClient.get<Paged<DrawEvent> & { chain_valid: boolean }>(
      `${ADMIN}/${id}/draw-log`,
      { params: { page, limit } },
    );
    return response.data;
  },

  // Эфир
  live: async (id: number) => {
    const response = await apiClient.get<LiveState>(`${ADMIN}/${id}/live`);
    return response.data;
  },

  lookup: async (id: number, input: string) => {
    const response = await apiClient.post<LiveLookup>(`${ADMIN}/${id}/live/lookup`, { input });
    return response.data;
  },

  fixWinner: async (id: number, lookupId: number, prizeId: number, slotNo?: number | null) => {
    const response = await apiClient.post<LiveWinner>(`${ADMIN}/${id}/live/winners`, {
      lookup_id: lookupId,
      prize_id: prizeId,
      ...(slotNo != null && { slot_no: slotNo }),
    });
    return response.data;
  },

  revokeWinner: async (id: number, winnerId: number, reason?: string) => {
    const response = await apiClient.post<LiveWinner>(
      `${ADMIN}/${id}/live/winners/${winnerId}/revoke`,
      { reason: reason ?? null },
    );
    return response.data;
  },

  contacts: async (id: number, lookupId: number) => {
    const response = await apiClient.post<LiveContacts>(
      `${ADMIN}/${id}/live/lookups/${lookupId}/contacts`,
    );
    return response.data;
  },

  profileLink: async (id: number, lookupId: number) => {
    const response = await apiClient.get<{ url: string }>(
      `${ADMIN}/${id}/live/lookups/${lookupId}/profile-link`,
    );
    return response.data;
  },
};
