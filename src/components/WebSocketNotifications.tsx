/**
 * Global WebSocket notifications handler.
 * Listens to all WebSocket events and shows appropriate toasts or modals.
 */

import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useWebSocket, type WSMessage } from '../hooks/useWebSocket';
import { useToast } from './Toast';
import { useAuthStore } from '../store/auth';
import { useCurrency } from '../hooks/useCurrency';
import { useSuccessNotification } from '../store/successNotification';
import {
  BanIcon,
  BellIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  CreditCardIcon,
  GiftIcon,
  RefreshIcon,
  RepeatIcon,
  UserIcon,
  WalletIcon,
  WarningIcon,
  XCircleIcon,
} from '@/components/icons';

const PROVIDER_RECURRING = {
  cashera: { name: 'Cashera', queryKey: 'cashera-recurring' },
  lava: { name: 'Lava', queryKey: 'lava-recurring' },
} as const;

// PayHot agreement states that do not stand for a successful auto-payment.
const PAYHOT_SILENT_STATUSES = new Set(['REVIEW', 'FAILED']);

const RECURRING_TOASTS = {
  activated: { key: 'activated', type: 'success', icon: '🔁', duration: 8000 },
  confirmed: { key: 'confirmed', type: 'success', icon: '🔁', duration: 8000 },
  failed: { key: 'failed', type: 'error', icon: '❌', duration: 10000 },
  past_due: { key: 'pastDue', type: 'warning', icon: '⚠️', duration: 10000 },
  cancelled: { key: 'cancelled', type: 'warning', icon: '🔕', duration: 8000 },
} as const;

export default function WebSocketNotifications() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const { formatAmount, currencySymbol } = useCurrency();
  const showSuccessModal = useSuccessNotification((state) => state.show);

  const handleMessage = useCallback(
    (message: WSMessage) => {
      const { type } = message;

      // Skip ticket events - they are handled by TicketNotificationBell
      if (type.startsWith('ticket.')) {
        return;
      }

      // Balance events
      if (type === 'balance.topup') {
        // Show prominent success modal for balance top-up
        showSuccessModal({
          type: 'balance_topup',
          amountKopeks: message.amount_kopeks,
          newBalanceKopeks: message.new_balance_kopeks,
        });
        // Refresh data
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        queryClient.invalidateQueries({ queryKey: ['transactions'] });
        refreshUser();
        return;
      }

      if (type === 'balance.change') {
        const amount = message.amount_rubles ?? (message.amount_kopeks ?? 0) / 100;
        const isPositive = amount >= 0;
        showToast({
          type: isPositive ? 'success' : 'info',
          title: t('wsNotifications.balance.changeTitle', 'Balance updated'),
          message:
            message.description ||
            t(
              'wsNotifications.balance.changeMessage',
              'Your balance has changed by {{amount}} {{currency}}',
              {
                amount: (isPositive ? '+' : '') + formatAmount(amount),
                currency: currencySymbol,
              },
            ),
          icon: <WalletIcon className="h-5 w-5" />,
          onClick: () => navigate('/balance'),
          duration: 5000,
        });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        queryClient.invalidateQueries({ queryKey: ['transactions'] });
        refreshUser();
        return;
      }

      // Subscription events
      if (type === 'subscription.activated') {
        // Show prominent success modal for subscription activation
        showSuccessModal({
          type: 'subscription_activated',
          expiresAt: message.expires_at,
          tariffName: message.tariff_name,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        refreshUser();
        return;
      }

      if (type === 'subscription.renewed') {
        // Show prominent success modal for subscription renewal
        showSuccessModal({
          type: 'subscription_renewed',
          amountKopeks: message.amount_kopeks,
          expiresAt: message.new_expires_at,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        refreshUser();
        return;
      }

      if (type === 'subscription.expiring') {
        showToast({
          type: 'warning',
          title: t('wsNotifications.subscription.expiringTitle', 'Subscription expiring soon'),
          message: t(
            'wsNotifications.subscription.expiringMessage',
            'Your subscription expires in {{days}} days',
            {
              days: message.days_left ?? 0,
            },
          ),
          icon: <ClockIcon className="h-5 w-5" />,
          onClick: () => navigate('/subscriptions'),
          duration: 10000,
        });
        return;
      }

      if (type === 'subscription.expired') {
        showToast({
          type: 'error',
          title: t('wsNotifications.subscription.expiredTitle', 'Subscription expired'),
          message: t(
            'wsNotifications.subscription.expiredMessage',
            'Your subscription has expired. Renew to continue using the service.',
          ),
          icon: <XCircleIcon className="h-5 w-5" />,
          onClick: () => navigate('/subscriptions'),
          duration: 10000,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        refreshUser();
        return;
      }

      if (type === 'subscription.daily_debit') {
        const amount = message.amount_rubles ?? (message.amount_kopeks ?? 0) / 100;
        showToast({
          type: 'info',
          title: t('wsNotifications.subscription.dailyDebitTitle', 'Daily charge'),
          message: t(
            'wsNotifications.subscription.dailyDebitMessage',
            'Daily subscription fee: {{amount}} {{currency}}',
            {
              amount: formatAmount(amount),
              currency: currencySymbol,
            },
          ),
          icon: <CalendarIcon className="h-5 w-5" />,
          duration: 5000,
        });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        refreshUser();
        return;
      }

      if (type === 'subscription.traffic_reset') {
        showToast({
          type: 'info',
          title: t('wsNotifications.subscription.trafficResetTitle', 'Traffic reset'),
          message: t(
            'wsNotifications.subscription.trafficResetMessage',
            'Your traffic limit has been reset',
          ),
          icon: <RefreshIcon className="h-5 w-5" />,
          duration: 5000,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        return;
      }

      if (type === 'subscription.devices_purchased') {
        // Show prominent success modal for device purchase
        showSuccessModal({
          type: 'devices_purchased',
          amountKopeks: message.amount_kopeks,
          devicesAdded: message.devices_added,
          newDeviceLimit: message.new_device_limit,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        queryClient.invalidateQueries({ queryKey: ['transactions'] });
        refreshUser();
        return;
      }

      if (type === 'subscription.traffic_purchased') {
        // Show prominent success modal for traffic purchase
        showSuccessModal({
          type: 'traffic_purchased',
          amountKopeks: message.amount_kopeks,
          trafficGbAdded: message.traffic_gb_added,
          newTrafficLimitGb: message.new_traffic_limit_gb,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        queryClient.invalidateQueries({ queryKey: ['transactions'] });
        refreshUser();
        return;
      }

      // Autopay events
      if (type === 'autopay.success') {
        const amount = message.amount_rubles ?? (message.amount_kopeks ?? 0) / 100;
        showToast({
          type: 'success',
          title: t('wsNotifications.autopay.successTitle', 'Auto-renewal successful'),
          message: t(
            'wsNotifications.autopay.successMessage',
            'Your subscription was auto-renewed for {{amount}} {{currency}}',
            {
              amount: formatAmount(amount),
              currency: currencySymbol,
            },
          ),
          icon: <RepeatIcon className="h-5 w-5" />,
          onClick: () => navigate('/subscriptions'),
          duration: 8000,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        refreshUser();
        return;
      }

      if (type === 'autopay.failed') {
        showToast({
          type: 'error',
          title: t('wsNotifications.autopay.failedTitle', 'Auto-renewal failed'),
          message:
            message.reason ||
            t('wsNotifications.autopay.failedMessage', 'Failed to auto-renew your subscription'),
          icon: <XCircleIcon className="h-5 w-5" />,
          onClick: () => navigate('/subscriptions'),
          duration: 10000,
        });
        return;
      }

      if (type === 'autopay.insufficient_funds') {
        const required = message.required_rubles ?? (message.required_kopeks ?? 0) / 100;
        const balance = message.balance_rubles ?? (message.balance_kopeks ?? 0) / 100;
        showToast({
          type: 'warning',
          title: t('wsNotifications.autopay.insufficientTitle', 'Insufficient funds'),
          message: t(
            'wsNotifications.autopay.insufficientMessage',
            'Need {{required}} {{currency}} for renewal, but balance is {{balance}} {{currency}}',
            {
              required: formatAmount(required),
              balance: formatAmount(balance),
              currency: currencySymbol,
            },
          ),
          icon: <CreditCardIcon className="h-5 w-5" />,
          onClick: () => navigate('/balance'),
          duration: 10000,
        });
        return;
      }

      if (type === 'cispay_recurring.updated') {
        queryClient.invalidateQueries({ queryKey: ['cispay-recurring'] });
        queryClient.invalidateQueries({ queryKey: ['subscription'] });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        return;
      }

      if (type === 'payhot_recurring.updated') {
        // Sent when a PayHot charge has been accepted. `status` is the state of
        // the recurring agreement, not of the charge: REVIEW (refund check) and
        // FAILED (binding failed) are not reported as a successful auto-payment.
        const agreementStatus = String(message.status ?? '').toUpperCase();
        if (!PAYHOT_SILENT_STATUSES.has(agreementStatus)) {
          const hasAmount = message.amount_rubles != null || message.amount_kopeks != null;
          const amount = message.amount_rubles ?? (message.amount_kopeks ?? 0) / 100;
          showToast({
            type: 'success',
            title: t('wsNotifications.payhotRecurring.chargedTitle'),
            message: hasAmount
              ? t('wsNotifications.payhotRecurring.chargedAmountMessage', {
                  amount: formatAmount(amount),
                  currency: currencySymbol,
                })
              : t('wsNotifications.payhotRecurring.chargedMessage'),
            icon: <span className="text-lg">🔁</span>,
            onClick: () => navigate('/subscriptions'),
            duration: 8000,
          });
        }
        queryClient.invalidateQueries({ queryKey: ['payhot-recurring'] });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        return;
      }

      // Cashera / Lava recurring events: `<provider>_recurring.<kind>`
      const recurringMatch =
        /^(cashera|lava)_recurring\.(activated|confirmed|failed|past_due|cancelled)$/.exec(type);
      if (recurringMatch) {
        const [, providerKey, kind] = recurringMatch;
        const provider = PROVIDER_RECURRING[providerKey as keyof typeof PROVIDER_RECURRING];
        const toast = RECURRING_TOASTS[kind as keyof typeof RECURRING_TOASTS];
        const amount = message.amount_rubles ?? (message.amount_kopeks ?? 0) / 100;
        const params = {
          provider: provider.name,
          amount: formatAmount(amount),
          currency: currencySymbol,
        };
        // A failed charge on an agreement the user already cancelled (e.g. an
        // expired invoice) is routine: refresh the data without an error toast.
        const failedAfterCancel =
          kind === 'failed' && String(message.status ?? '').toUpperCase() === 'CANCELLED';
        if (!failedAfterCancel) {
          showToast({
            type: toast.type,
            title: t(`wsNotifications.providerRecurring.${toast.key}Title`, params),
            message: t(`wsNotifications.providerRecurring.${toast.key}Message`, params),
            icon: <span className="text-lg">{toast.icon}</span>,
            onClick: () => navigate('/subscriptions'),
            duration: toast.duration,
          });
        }
        queryClient.invalidateQueries({
          queryKey:
            message.subscription_id != null
              ? [provider.queryKey, message.subscription_id]
              : [provider.queryKey],
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        if (kind === 'confirmed' || kind === 'activated') {
          refreshUser();
        }
        return;
      }

      // SBP recurring events
      if (type === 'sbp_recurring.confirmed') {
        const amount = message.amount_rubles ?? (message.amount_kopeks ?? 0) / 100;
        showToast({
          type: 'success',
          title: t('wsNotifications.sbpRecurring.confirmedTitle', 'SBP payment confirmed'),
          message: t(
            'wsNotifications.sbpRecurring.confirmedMessage',
            'Payment of {{amount}} {{currency}} was charged successfully',
            {
              amount: formatAmount(amount),
              currency: currencySymbol,
            },
          ),
          icon: <RepeatIcon className="h-5 w-5" />,
          onClick: () => navigate('/subscriptions'),
          duration: 8000,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'sbp-recurring',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        refreshUser();
        return;
      }

      if (type === 'sbp_recurring.activated') {
        showToast({
          type: 'success',
          title: t('wsNotifications.sbpRecurring.activatedTitle', 'SBP auto-payment connected'),
          message: t(
            'wsNotifications.sbpRecurring.activatedMessage',
            'SBP auto-payment has been successfully connected',
          ),
          icon: <RepeatIcon className="h-5 w-5" />,
          onClick: () => navigate('/subscriptions'),
          duration: 8000,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'sbp-recurring',
        });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        refreshUser();
        return;
      }

      if (type === 'sbp_recurring.failed') {
        showToast({
          type: 'error',
          title: t('wsNotifications.sbpRecurring.failedTitle', 'SBP payment failed'),
          message: t(
            'wsNotifications.sbpRecurring.failedMessage',
            'Failed to charge your SBP auto-payment',
          ),
          icon: <XCircleIcon className="h-5 w-5" />,
          onClick: () => navigate('/subscriptions'),
          duration: 10000,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'sbp-recurring',
        });
        return;
      }

      if (type === 'sbp_recurring.past_due') {
        showToast({
          type: 'warning',
          title: t('wsNotifications.sbpRecurring.pastDueTitle', 'SBP payment overdue'),
          message: t(
            'wsNotifications.sbpRecurring.pastDueMessage',
            'Your SBP auto-payment is overdue. Please check your banking app.',
          ),
          icon: <WarningIcon className="h-5 w-5" />,
          onClick: () => navigate('/subscriptions'),
          duration: 10000,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'sbp-recurring',
        });
        return;
      }

      if (type === 'sbp_recurring.cancelled') {
        showToast({
          type: 'warning',
          title: t('wsNotifications.sbpRecurring.cancelledTitle', 'SBP auto-payment disabled'),
          message: t(
            'wsNotifications.sbpRecurring.cancelledMessage',
            'SBP auto-payment has been disabled',
          ),
          icon: <BellIcon className="h-5 w-5" />,
          onClick: () => navigate('/subscriptions'),
          duration: 8000,
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'subscription',
        });
        queryClient.invalidateQueries({
          predicate: (query) =>
            Array.isArray(query.queryKey) && query.queryKey[0] === 'sbp-recurring',
        });
        return;
      }

      // Account events
      if (type === 'account.banned') {
        showToast({
          type: 'error',
          title: t('wsNotifications.account.bannedTitle', 'Account blocked'),
          message:
            message.reason ||
            t('wsNotifications.account.bannedMessage', 'Your account has been blocked'),
          icon: <BanIcon className="h-5 w-5" />,
          duration: 15000,
        });
        refreshUser();
        return;
      }

      if (type === 'account.unbanned') {
        showToast({
          type: 'success',
          title: t('wsNotifications.account.unbannedTitle', 'Account unblocked'),
          message: t('wsNotifications.account.unbannedMessage', 'Your account has been unblocked'),
          icon: <CheckCircleIcon className="h-5 w-5" />,
          duration: 8000,
        });
        refreshUser();
        return;
      }

      if (type === 'account.warning') {
        showToast({
          type: 'warning',
          title: t('wsNotifications.account.warningTitle', 'Warning'),
          message:
            message.message ||
            t('wsNotifications.account.warningMessage', 'You have received a warning'),
          icon: <WarningIcon className="h-5 w-5" />,
          duration: 10000,
        });
        return;
      }

      // Referral events
      if (type === 'referral.bonus') {
        const bonus = message.bonus_rubles ?? (message.bonus_kopeks ?? 0) / 100;
        showToast({
          type: 'success',
          title: t('wsNotifications.referral.bonusTitle', 'Referral bonus'),
          message: message.referral_name
            ? t(
                'wsNotifications.referral.bonusWithName',
                'You received {{amount}} {{currency}} bonus from {{name}}!',
                {
                  amount: formatAmount(bonus),
                  currency: currencySymbol,
                  name: message.referral_name,
                },
              )
            : t(
                'wsNotifications.referral.bonusMessage',
                'You received {{amount}} {{currency}} referral bonus!',
                {
                  amount: formatAmount(bonus),
                  currency: currencySymbol,
                },
              ),
          icon: <GiftIcon className="h-5 w-5" />,
          onClick: () => navigate('/referral'),
          duration: 8000,
        });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        queryClient.invalidateQueries({ queryKey: ['referral-stats'] });
        refreshUser();
        return;
      }

      if (type === 'referral.registered') {
        showToast({
          type: 'success',
          title: t('wsNotifications.referral.registeredTitle', 'New referral'),
          message: message.referral_name
            ? t(
                'wsNotifications.referral.registeredWithName',
                '{{name}} joined using your referral link!',
                { name: message.referral_name },
              )
            : t(
                'wsNotifications.referral.registeredMessage',
                'Someone joined using your referral link!',
              ),
          icon: <UserIcon className="h-5 w-5" />,
          onClick: () => navigate('/referral'),
          duration: 6000,
        });
        queryClient.invalidateQueries({ queryKey: ['referral-stats'] });
        return;
      }

      // Payment received
      if (type === 'payment.received') {
        const amount = message.amount_rubles ?? (message.amount_kopeks ?? 0) / 100;
        showToast({
          type: 'success',
          title: t('wsNotifications.payment.receivedTitle', 'Payment received'),
          message: t(
            'wsNotifications.payment.receivedMessage',
            'Payment of {{amount}} {{currency}} received',
            {
              amount: formatAmount(amount),
              currency: currencySymbol,
            },
          ),
          icon: <CreditCardIcon className="h-5 w-5" />,
          onClick: () => navigate('/balance'),
          duration: 6000,
        });
        queryClient.invalidateQueries({ queryKey: ['balance'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        queryClient.invalidateQueries({ queryKey: ['transactions'] });
        refreshUser();
        return;
      }
    },
    [
      t,
      showToast,
      showSuccessModal,
      navigate,
      queryClient,
      refreshUser,
      formatAmount,
      currencySymbol,
    ],
  );

  // Connect to WebSocket and handle messages
  useWebSocket({
    onMessage: handleMessage,
  });

  // This component doesn't render anything
  return null;
}
