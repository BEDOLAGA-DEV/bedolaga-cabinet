// User types
export interface User {
  id: number;
  telegram_id: number | null; // Nullable для email-only пользователей
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  email_verified: boolean;
  /** Ownership of the address is confirmed (email link, Google/Discord). `email_verified` only means the address can sign in. */
  email_proven?: boolean;
  balance_kopeks: number;
  balance_rubles: number;
  referral_code: string | null;
  language: string;
  created_at: string;
  auth_type: 'telegram' | 'email' | 'google' | 'yandex' | 'discord' | 'vk'; // Тип аутентификации
}

// Фото профиля Telegram для шапки: подписанная ссылка на прокси медиа бота или null.
export interface UserAvatarResponse {
  photo_url: string | null;
}

// OAuth types
export interface OAuthProvider {
  name: string;
  display_name: string;
}

// Campaign bonus info (returned during auth)
export interface CampaignBonusInfo {
  campaign_name: string;
  bonus_type: 'balance' | 'subscription' | 'tariff' | 'none';
  balance_kopeks: number;
  subscription_days: number | null;
  tariff_name: string | null;
}

// Auth types
export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: User;
  campaign_bonus?: CampaignBonusInfo | null;
  /** Email confirmation handed the account to the mailbox owner: the earlier password was removed. */
  password_cleared?: boolean;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface RegisterResponse {
  message: string;
  email: string;
  requires_verification: boolean;
}

// Subscription types
export interface ServerInfo {
  uuid: string;
  name: string;
  country_code: string | null;
}

export interface TrafficAccountingSummary {
  traffic_accounting_mode?: 'legacy' | 'managed';
  traffic_remaining_gb?: number | null;
  base_traffic_remaining_gb?: number | null;
  next_traffic_refresh_at?: string | null;
}

export interface TrafficPurchase {
  remaining_gb?: number | null;
  id: number;
  traffic_gb: number;
  expires_at: string;
  created_at: string;
  days_remaining: number;
  progress_percent: number;
}

export interface Subscription extends TrafficAccountingSummary {
  id: number;
  status: string;
  is_trial: boolean;
  start_date: string;
  end_date: string;
  days_left: number;
  hours_left: number;
  minutes_left: number;
  time_left_display: string;
  traffic_limit_gb: number;
  traffic_used_gb: number;
  traffic_used_percent: number;
  device_limit: number;
  connected_squads: string[];
  servers: ServerInfo[];
  autopay_enabled: boolean;
  autopay_days_before: number;
  subscription_url: string | null;
  hide_subscription_link: boolean;
  is_active: boolean;
  is_expired: boolean;
  is_limited: boolean;
  traffic_purchases?: TrafficPurchase[];
  // Daily tariff fields
  is_daily?: boolean;
  is_daily_paused?: boolean;
  daily_price_kopeks?: number;
  next_daily_charge_at?: string; // ISO datetime string
  // Tariff info
  tariff_id?: number;
  tariff_name?: string;
  traffic_reset_mode?: string;
  /** Старая подписка (куплена в классике, тарифа нет, оператор на тарифах): продления и автоплатежа нет, только переход на тариф. */
  requires_tariff_selection?: boolean;
}

// Response wrapper for subscription status endpoint
export interface SubscriptionStatusResponse {
  has_subscription: boolean;
  subscription: Subscription | null;
}

// Multi-tariff subscription list item (from GET /cabinet/subscriptions)
export interface SubscriptionListItem extends TrafficAccountingSummary {
  id: number;
  status: string;
  tariff_id: number | null;
  tariff_name: string | null;
  traffic_limit_gb: number;
  traffic_used_gb: number;
  device_limit: number;
  end_date: string | null;
  subscription_url: string | null;
  subscription_crypto_link: string | null;
  is_trial: boolean;
  is_daily?: boolean;
  is_daily_paused?: boolean;
  autopay_enabled: boolean;
  connected_squads: string[] | null;
  /** Старая подписка (куплена в классике, тарифа нет, оператор на тарифах): карточка ведёт на выбор тарифа. */
  requires_tariff_selection?: boolean;
}

// Response from GET /cabinet/subscriptions (multi-tariff)
export interface SubscriptionsListResponse {
  subscriptions: SubscriptionListItem[];
  multi_tariff_enabled: boolean;
}

// Device types
export interface Device {
  hwid: string;
  platform: string;
  device_model: string;
  /** VPN client read by the bot from the panel's User-Agent, e.g. "Happ 4.12.0". */
  client_app?: string | null;
  created_at: string | null;
  /** Last subscription refresh from this device. */
  updated_at?: string | null;
  /**
   * User-set local alias persisted in the bot DB (`user_device_aliases`).
   * `null` when the user hasn't renamed the device — clients fall back
   * to `device_model` / `platform` for display.
   */
  local_name?: string | null;
}

export interface RenewalOption {
  period_days: number;
  price_kopeks: number;
  price_rubles: number;
  discount_percent: number;
  original_price_kopeks: number | null;
  /** Период, отмеченный оператором как самый выгодный. */
  is_highlighted?: boolean;
}

export interface TrafficPackage {
  gb: number;
  price_kopeks: number;
  price_rubles: number;
  is_unlimited: boolean;
  // Discount fields (from promo group)
  base_price_kopeks?: number;
  discount_percent?: number;
  discount_kopeks?: number;
}

export interface TrialInfo {
  is_available: boolean;
  duration_days: number;
  traffic_limit_gb: number;
  device_limit: number;
  requires_payment: boolean;
  price_kopeks: number;
  price_rubles: number;
  reason_unavailable: string | null;
}

// Purchase options types
export interface TrafficOption {
  value: number;
  label: string;
  price_kopeks: number;
  price_label: string;
  original_price_kopeks?: number;
  original_price_label?: string;
  discount_percent?: number;
  is_available: boolean;
  is_default?: boolean;
}

export interface ServerOption {
  uuid: string;
  name: string;
  price_kopeks: number;
  price_label: string;
  original_price_kopeks?: number;
  original_price_label?: string;
  discount_percent?: number;
  is_available: boolean;
}

export interface DevicesConfig {
  min: number;
  max: number;
  default: number;
  current: number;
  price_per_device_kopeks: number;
  price_per_device_label: string;
  price_per_device_original_kopeks?: number;
  discount_percent?: number;
}

export interface TrafficConfig {
  selectable: boolean;
  mode: string;
  options: TrafficOption[];
  default?: number;
  current?: number;
}

export interface ServersConfig {
  options: ServerOption[];
  min: number;
  max: number;
  default: string[];
  selected: string[];
}

export interface PeriodOption {
  id: string;
  period_days: number;
  months: number;
  label: string;
  price_kopeks: number;
  price_label: string;
  per_month_price_kopeks: number;
  per_month_price_label: string;
  discount_percent?: number;
  original_price_kopeks?: number;
  original_price_label?: string;
  is_available: boolean;
  traffic: TrafficConfig;
  servers: ServersConfig;
  devices: DevicesConfig;
}

// Tariff types for tariffs mode
export interface TariffPeriod {
  days: number;
  months: number;
  label: string;
  price_kopeks: number;
  price_label: string;
  price_per_month_kopeks: number;
  price_per_month_label: string;
  // Discount info (if promo group discount applied)
  original_price_kopeks?: number;
  original_price_label?: string;
  original_per_month_kopeks?: number;
  original_per_month_label?: string;
  discount_percent?: number;
  discount_amount_kopeks?: number;
  discount_label?: string;
  // Extra devices info (additional devices beyond tariff base)
  extra_devices_count?: number;
  extra_devices_cost_kopeks?: number;
  extra_devices_cost_label?: string;
  base_tariff_price_kopeks?: number;
  base_tariff_price_label?: string;
  /** Период, отмеченный оператором как самый выгодный. */
  is_highlighted?: boolean;
}

export interface TariffServer {
  uuid: string;
  name: string;
}

export interface Tariff {
  id: number;
  name: string;
  description: string | null;
  /** Тариф отмечен оператором как выгодный — выделяется в списке. */
  is_highlighted?: boolean;
  tier_level: number;
  traffic_limit_gb: number;
  traffic_limit_label: string;
  is_unlimited_traffic: boolean;
  device_limit: number;
  purchase_device_selection_supported?: boolean;
  base_device_limit?: number;
  extra_devices_count: number;
  servers_count: number;
  servers: TariffServer[];
  periods: TariffPeriod[];
  is_current: boolean;
  is_available: boolean;
  // Custom days options
  custom_days_enabled?: boolean;
  price_per_day_kopeks?: number;
  min_days?: number;
  max_days?: number;
  // Custom traffic options
  custom_traffic_enabled?: boolean;
  traffic_price_per_gb_kopeks?: number;
  min_traffic_gb?: number;
  max_traffic_gb?: number;
  // Device price
  device_price_kopeks?: number;
  // Traffic topup options
  traffic_topup_enabled?: boolean;
  traffic_topup_packages?: number[];
  max_topup_traffic_gb?: number;
  // Daily tariff options
  is_daily?: boolean;
  daily_price_kopeks?: number;
  // Promo group discount info
  promo_group_name?: string;
  original_device_price_kopeks?: number;
  device_discount_percent?: number;
  original_daily_price_kopeks?: number;
  daily_discount_percent?: number;
  original_price_per_day_kopeks?: number;
  custom_days_discount_percent?: number;
  custom_days_pricing?: {
    price_per_day_kopeks: number;
    device_price_kopeks: number;
    period_prices: Record<string, number>;
    default_device_discount_percent: number;
    discounts_by_days: Record<string, { period: number; devices: number }>;
  };
  // Traffic reset
  traffic_reset_mode?: string;
  // Multi-tariff: already purchased by user
  is_purchased?: boolean;
}

export interface TariffsPurchaseOptions {
  sales_mode: 'tariffs';
  tariffs: Tariff[];
  current_tariff_id: number | null;
  balance_kopeks: number;
  balance_label: string;
  // New fields for expired subscription handling
  subscription_status?: string;
  subscription_is_expired?: boolean;
  // Free (0₽) source tariff: switch is blocked (free days must reset),
  // tariff cards must offer the purchase flow instead of the prorated switch
  subscription_on_free_tariff?: boolean;
  has_subscription?: boolean;
  // Multi-tariff: all available tariffs already purchased
  all_tariffs_purchased?: boolean;
  // Мультитариф: купленный тариф можно купить ещё раз копией и перейти на него
  // сменой. Нет флага — бэкенд копий не знает, купленные тарифы прячутся.
  tariff_copies_enabled?: boolean;
  // СБП-оформление (Platega recurrent): показывать кнопку «Оформить с
  // автооплатой СБП» рядом с покупкой с баланса
  platega_recurrent_enabled?: boolean;
  lava_recurrent_enabled?: boolean;
  cashera_recurrent_enabled?: boolean;
  cispay_recurrent_enabled?: boolean;
  payhot_recurrent_enabled?: boolean;
  payhot_recurrent_methods?: ('card' | 'sbp')[];
}

export interface ClassicPurchaseOptions {
  payhot_recurrent_enabled?: boolean;
  payhot_recurrent_methods?: ('card' | 'sbp')[];
  sales_mode: 'classic';
  currency: string;
  balance_kopeks: number;
  balance_label: string;
  subscription_id: number | null;
  periods: PeriodOption[];
  traffic: TrafficConfig;
  servers: ServersConfig;
  devices: DevicesConfig;
  selection: {
    period_id: string;
    period_days: number;
    traffic_value: number;
    servers: string[];
    devices: number;
  };
}

export type PurchaseOptions = TariffsPurchaseOptions | ClassicPurchaseOptions;

export interface PurchaseSelection {
  period_id?: string;
  period_days?: number;
  traffic_value?: number;
  servers?: string[];
  devices?: number;
}

export interface PurchasePreview {
  total_price_kopeks: number;
  total_price_label: string;
  original_price_kopeks?: number;
  original_price_label?: string;
  discount_percent?: number;
  discount_label?: string;
  per_month_price_kopeks: number;
  per_month_price_label: string;
  breakdown: { label: string; value: string }[];
  balance_kopeks: number;
  balance_label: string;
  missing_amount_kopeks: number;
  missing_amount_label?: string;
  can_purchase: boolean;
  status_message?: string;
}

// Balance types
export interface Balance {
  balance_kopeks: number;
  balance_rubles: number;
}

export interface Transaction {
  id: number;
  type: string;
  amount_kopeks: number;
  amount_rubles: number;
  description: string | null;
  payment_method: string | null;
  is_completed: boolean;
  created_at: string;
  completed_at: string | null;
}

export interface PaymentMethodOption {
  id: string;
  name: string;
  min_amount_kopeks?: number;
  description?: string | null;
}

export interface PaymentMethod {
  id: string;
  name: string;
  description: string | null;
  min_amount_kopeks: number;
  max_amount_kopeks: number;
  is_available: boolean;
  options?: PaymentMethodOption[] | null;
  quick_amounts?: number[];
  // Если true — после получения payment_url кабинет сразу делает
  // window.location.href вместо показа панели с кнопкой "Открыть".
  open_url_direct?: boolean;
}

// Referral types
export interface ReferralInfo {
  referral_code: string;
  referral_link: string;
  bot_referral_link?: string;
  total_referrals: number;
  active_referrals: number;
  total_earnings_kopeks: number;
  total_earnings_rubles: number;
  /**
   * Days rewards are recorded with amount_kopeks = 0 by design, so they never
   * show up in the money totals. Without this field a partner on a days-based
   * programme sees a flat zero while rewards keep arriving.
   */
  total_earnings_days?: number;
  commission_percent: number;
  available_balance_kopeks: number;
  available_balance_rubles: number;
  withdrawn_kopeks: number;
  /** Earnings in the wallet still maturing (not yet withdrawable). */
  maturing_kopeks?: number;
}

export interface ReferralTerms {
  is_enabled: boolean;
  commission_percent: number;
  minimum_topup_kopeks: number;
  minimum_topup_rubles: number;
  first_topup_bonus_kopeks: number;
  first_topup_bonus_rubles: number;
  inviter_bonus_kopeks: number;
  inviter_bonus_rubles: number;
  max_commission_payments: number;
  partner_section_visible?: boolean;
  /**
   * Under the `levels` scheme the flat fields above govern nothing: payouts come
   * from the reward-level table. `level_descriptions` is generated server-side
   * from the same config the payout engine reads, so the terms shown here cannot
   * drift away from what is actually paid.
   */
  scheme?: 'legacy' | 'levels';
  level_descriptions?: string[];
  referee_bonus_description?: string | null;
  max_level_depth?: number;
  /**
   * What a level number means. Under `chain` the listed levels apply at the same
   * time, each paying a different person up the chain. Under `tiers` exactly ONE
   * applies — the highest rank the partner has reached — and only the direct
   * referrer is ever paid, so the same list must not be read as cumulative.
   */
  levels_mode?: ReferralLevelsMode;
  /** The viewer's own rank. Only meaningful under `tiers`. */
  tier_current_level?: number | null;
  tier_next_level?: number | null;
  tier_next_remaining?: number;
  tier_referrals_any?: number;
  tier_referrals_active?: number;
  /**
   * Programme levels broken into parts, ordered the way they should be shown:
   * by number under `chain`, by ascending threshold under `tiers`. Built by the
   * same server code that formats the bot's text, so the two cannot drift apart.
   */
  levels?: ReferralProgramLevel[];
  /** The partner's personal rate when it overrides the level's own percent. */
  personal_percent?: number | null;
  /**
   * What the user is allowed to choose. Until an administrator allows it the
   * settings card is not shown at all: a choice that changes nothing promises
   * an influence it does not have.
   */
  allow_reward_kind_choice?: boolean;
  allow_days_target_choice?: boolean;
  /** 'money' | 'days' | null — null means "whatever the level gives". */
  reward_preference?: string | null;
  days_target_subscription_id?: number | null;
  days_target_options?: ReferralDaysTargetOption[];
  /**
   * What each side of the choice actually gives, computed without regard to the
   * choice already made: the cards must show what every option yields, not only
   * the selected one. null means the rule has no such side.
   */
  reward_choice_money?: string | null;
  reward_choice_days?: string | null;
}

/** A subscription the reward days can be directed to. */
export interface ReferralDaysTargetOption {
  id: number;
  tariff_name: string | null;
  /** Shown next to the name: several subscriptions may share a tariff. */
  end_date: string | null;
}

/** One level of the referral programme, as shown to the user. */
export interface ReferralProgramLevel {
  level: number;
  is_current: boolean;
  /** Ready-made reward chips: "25% от суммы", "50 ₽", "7 дн. подписки (Про)". */
  rewards: string[];
  /** False means this level pays the referrer nothing — shown only when it is theirs. */
  pays_referrer: boolean;
  trigger: string;
  trigger_label: string;
  required_referrals: number;
  required_referrals_active_only: boolean;
  /** What the invited user gets at this level, or null. */
  referee_reward: string | null;
}

/** Whether a level number is chain depth or a rank earned by referral count. */
export type ReferralLevelsMode = 'chain' | 'tiers';

/** A reward level of the referral chain, as edited in the admin cabinet. */
export interface ReferralRewardLevel {
  level: number;
  is_active: boolean;
  /** Which bonuses are active on this level. */
  reward_mode: 'money' | 'days' | 'both';
  trigger: 'registration' | 'first_topup' | 'every_topup';
  referrer_percent: number | null;
  referrer_fixed_kopeks: number | null;
  referrer_days: number;
  referrer_tariff_id: number | null;
  referrer_tariff_name?: string | null;
  referee_fixed_kopeks: number | null;
  referee_days: number;
  referee_tariff_id: number | null;
  referee_tariff_name?: string | null;
  max_payments: number;
  /**
   * How many referrals unlock this level; 0 means available from the start.
   * The level NUMBER says whose top-up pays you (1 = someone you invited,
   * 2 = someone they invited); this says when you start earning from that link
   * at all — which is what "what do I get a level for" was missing.
   */
  required_referrals: number;
  /** Count only referrals who topped up at least once. */
  required_referrals_active_only: boolean;
}

export interface ReferralRewardTariffOption {
  id: number;
  name: string;
}

export interface ReferralRewardLevels {
  scheme: 'legacy' | 'levels';
  /** Pinned in .env: the switch would not apply and would lose on restart. */
  scheme_locked_by_env: boolean;
  /**
   * Chain depth under `chain`; under `tiers` there is no chain and every level
   * works as a rank, so this must not gate what is shown.
   */
  levels_mode: ReferralLevelsMode;
  /** Pinned in .env: the switch would not apply and would lose on restart. */
  levels_mode_locked_by_env: boolean;
  /**
   * With multi-tariff off, subscriptions carry no tariff and days aimed at one
   * are never granted. The tariff dropdown is still full, so without this flag
   * the setting looks valid and silently does nothing.
   */
  multi_tariff_enabled: boolean;
  /** Pinned in .env: the depth field would be refused with 409 and revert on restart. */
  max_level_depth_locked_by_env: boolean;
  /** The chain is not walked deeper than this, so deeper levels never pay. */
  max_level_depth: number;
  max_supported_level: number;
  levels: ReferralRewardLevel[];
  /**
   * Served with the levels rather than fetched from /admin/tariffs, which needs a
   * different permission — an admin holding only partners:settings would otherwise
   * see no tariff to pick, which is exactly the config where days are dropped.
   */
  available_tariffs: ReferralRewardTariffOption[];
  /**
   * What the legacy import could not express as a level — commission tiers have
   * no equivalent here. Only ever populated by the import response; losing them
   * silently would be worse than not importing them.
   */
  import_notes?: string[];
}

// Ticket types
/** Attachment sent with a ticket message (request body). */
export interface TicketMediaItem {
  type: 'photo' | 'video' | 'document';
  file_id: string;
  caption?: string | null;
  /** Signed, expiring download token (response only). */
  token?: string | null;
}

/**
 * Stored attachment as returned by the backend (TicketMediaItemResponse).
 * Unlike request items, any Telegram type may come back (albums keep audio,
 * voice, stickers…), and captions can be up to 1024 characters.
 */
export interface TicketMediaItemResponse {
  type: string;
  file_id: string;
  caption?: string | null;
  /** Signed, expiring download token. */
  token?: string | null;
}

export interface TicketMessage {
  id: number;
  message_text: string;
  is_from_admin: boolean;
  has_media: boolean;
  media_type: string | null;
  media_file_id: string | null;
  /** Signed, expiring download token for the legacy single media_file_id. */
  media_token?: string | null;
  media_caption: string | null;
  media_items?: TicketMediaItemResponse[] | null;
  created_at: string;
}

export interface Ticket {
  id: number;
  title: string;
  status: string;
  priority: string;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  messages_count: number;
  last_message: TicketMessage | null;
}

export interface TicketDetail extends Omit<Ticket, 'messages_count' | 'last_message'> {
  is_reply_blocked: boolean;
  messages: TicketMessage[];
}

// Гейт согласия с офертой/политикой на экране первой авторизации.
// documents — ключи документов, которые бэк реально требует отметить.
export interface LegalConsentConfig {
  required: boolean;
  prechecked: boolean;
  documents: string[];
}

export interface SupportConfig {
  tickets_enabled: boolean;
  support_type: 'tickets' | 'profile' | 'url' | 'both';
  support_url?: string | null;
  support_username?: string | null;
  /** Резолвнутый контакт ведёт в Telegram, а не на внешний хелпдеск. */
  contact_is_telegram?: boolean;
}

// Paginated response
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

// App config types (for connection setup)
export interface LocalizedText {
  [key: string]: string;
}

// Remnawave format types
export interface RemnawaveButtonClient {
  url?: string;
  link?: string;
  text: LocalizedText;
  type?: 'external' | 'subscriptionLink' | 'copyButton';
  svgIconKey?: string;
  resolvedUrl?: string;
}

export interface RemnawaveBlockClient {
  title: LocalizedText;
  description: LocalizedText;
  buttons?: RemnawaveButtonClient[];
  svgIconKey?: string;
  svgIconColor?: string;
}

export interface RemnawaveAppClient {
  name: string;
  featured?: boolean;
  deepLink?: string | null;
  svgIconKey?: string;
  blocks: RemnawaveBlockClient[];
}

export interface RemnawavePlatformData {
  svgIconKey?: string;
  displayName?: LocalizedText;
  apps: RemnawaveAppClient[];
}

export interface AppConfig {
  platformNames: Record<string, LocalizedText>;
  hasSubscription: boolean;
  subscriptionUrl: string | null;
  hideLink?: boolean;
  branding?: {
    name?: string;
    logoUrl?: string;
    supportUrl?: string;
  };

  // Remnawave
  isRemnawave?: boolean;
  svgLibrary?: Record<string, string | { svgString: string }>;
  baseTranslations?: Record<string, LocalizedText>;
  baseSettings?: { isShowTutorialButton: boolean; tutorialUrl: string };
  uiConfig?: {
    installationGuidesBlockType?: 'cards' | 'timeline' | 'accordion' | 'minimal';
  };

  platforms: Record<string, RemnawavePlatformData>;
}

// Pending payment types
export interface PendingPayment {
  source?: 'provider' | 'landing';
  id: number;
  method: string;
  method_display: string;
  identifier: string;
  amount_kopeks: number;
  amount_rubles: number;
  status: string;
  status_emoji: string;
  status_text: string;
  is_paid: boolean;
  is_checkable: boolean;
  created_at: string;
  expires_at: string | null;
  payment_url: string | null;
  user_id?: number;
  user_telegram_id?: number;
  user_username?: string | null;
  user_email?: string | null;
}

export interface ManualCheckResponse {
  success: boolean;
  message: string;
  payment: PendingPayment | null;
  status_changed: boolean;
  old_status: string | null;
  new_status: string | null;
}

// Saved payment method (card) for recurrent payments
export interface SavedCard {
  id: number;
  method_type: string;
  card_last4: string | null;
  card_type: string | null;
  title: string | null;
  created_at: string;
}

export interface SavedCardsResponse {
  topup_enabled?: boolean;
  cards: SavedCard[];
  recurrent_enabled: boolean;
}

// Platega SBP recurring auto-payment status for a subscription
export interface SbpRecurringInfo {
  status: string; // 'none' | 'PENDING' | 'ACTIVE' | 'PAST_DUE'
  interval?: number; // 1=day,2=week,3=month,4=year
  amount_kopeks?: number;
  next_charge_at?: string | null;
  redirect_url?: string | null;
}

/**
 * Автопродление Lava. В отличие от Platega период задан продуктом в кабинете
 * Lava и приезжает числом дней (charge_days), а не enum-интервалом.
 */
export interface LavaRecurringInfo {
  status: string; // 'none' | 'PENDING' | 'ACTIVE' | 'PAST_DUE'
  charge_days?: number;
  amount_kopeks?: number;
  next_charge_at?: string | null;
  redirect_url?: string | null;
}

export interface CasheraRecurringInfo {
  status: string; // 'none' | 'PENDING' | 'ACTIVE' | 'PAST_DUE'
  charge_days?: number;
  interval?: string; // daily | weekly | monthly | yearly
  amount_kopeks?: number;
  next_charge_at?: string | null;
  redirect_url?: string | null;
}

// Ticket notifications types
export interface TicketNotification {
  id: number;
  ticket_id: number;
  notification_type: 'new_ticket' | 'admin_reply' | 'user_reply';
  message: string | null;
  is_read: boolean;
  created_at: string;
  read_at: string | null;
}

export interface TicketNotificationList {
  items: TicketNotification[];
  unread_count: number;
}

export interface UnreadCountResponse {
  unread_count: number;
}

export interface TicketSettings {
  sla_enabled: boolean;
  sla_minutes: number;
  sla_check_interval_seconds: number;
  sla_reminder_cooldown_minutes: number;
  support_system_mode: string;
  cabinet_user_notifications_enabled: boolean;
  cabinet_admin_notifications_enabled: boolean;
  /** Поля, закреплённые в .env: из кабинета их не изменить. */
  env_locked?: string[];
}

// Payment method config types (admin)
export interface PaymentMethodSubOptionInfo {
  id: string;
  name: string;
  is_provider_enabled?: boolean;
}

export interface PaymentMethodConfig {
  method_id: string;
  sort_order: number;
  is_enabled: boolean;
  display_name: string | null;
  default_display_name: string;
  description: string | null;
  sub_options: Record<string, boolean> | null;
  available_sub_options: PaymentMethodSubOptionInfo[] | null;
  quick_amounts: number[] | null;
  default_quick_amounts: number[];
  min_amount_kopeks: number | null;
  max_amount_kopeks: number | null;
  default_min_amount_kopeks: number;
  default_max_amount_kopeks: number;
  user_type_filter: 'all' | 'telegram' | 'email';
  first_topup_filter: 'any' | 'yes' | 'no';
  promo_group_filter_mode: 'all' | 'selected';
  allowed_promo_group_ids: number[];
  open_url_direct: boolean;
  is_provider_configured: boolean;
  created_at: string | null;
  updated_at: string | null;
}

export interface PromoGroupSimple {
  id: number;
  name: string;
}

// Account Linking
export interface LinkedProvider {
  provider: string;
  linked: boolean;
  identifier: string | null;
  /** Email that unlinking forgets: it came from this provider and no password makes it a login. */
  forgets_email?: string | null;
}

export interface LinkedProvidersResponse {
  providers: LinkedProvider[];
}

export interface LinkCallbackResponse {
  success: boolean;
  message: string | null;
  merge_required: boolean;
  merge_token: string | null;
}

export interface ServerCompleteResponse extends LinkCallbackResponse {
  provider: string;
  /** Nothing is linked yet: the app that started linking confirms it with this code. */
  confirmation_required?: boolean;
  confirmation_code?: string | null;
  provider_email?: string | null;
}

export interface ServerConfirmResponse extends LinkCallbackResponse {
  provider: string;
  provider_email: string | null;
}

// Account Merge
export interface MergeSubscriptionPreview {
  status: string;
  is_trial: boolean;
  end_date: string | null;
  traffic_limit_gb: number;
  traffic_used_gb: number;
  device_limit: number;
  tariff_name: string | null;
  autopay_enabled: boolean;
}

export interface MergeAccountPreview {
  id: number;
  username: string | null;
  first_name: string | null;
  email: string | null;
  auth_methods: string[];
  balance_kopeks: number;
  subscription: MergeSubscriptionPreview | null;
  created_at: string | null;
}

export interface MergePreviewResponse {
  primary: MergeAccountPreview;
  secondary: MergeAccountPreview;
  expires_in_seconds: number;
}

export interface MergeResponse {
  success: boolean;
  access_token: string | null;
  refresh_token: string | null;
  user: User | null;
}
