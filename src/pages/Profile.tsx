import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { uiLocale } from '@/utils/uiLocale';
import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useDestructiveConfirm, usePlatform } from '@/platform';
import { copyToClipboard } from '@/utils/clipboard';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { applyReissuedSession, useAuthStore } from '../store/auth';
import { displayName } from '../utils/displayName';
import { authApi } from '../api/auth';
import { LegalDocumentLinks } from '../components/SiteLegalLinks';
import { isValidEmail } from '../utils/validation';
import { useCountdown } from '../hooks/useCountdown';
import { getApiErrorMessage, isRateLimitedError } from '../utils/api-error';
import {
  notificationsApi,
  type NotificationSettings,
  type NotificationSettingsUpdate,
} from '../api/notifications';
import { referralApi } from '../api/referral';
import { brandingApi, type EmailAuthEnabled } from '../api/branding';
import { UI } from '../config/constants';
import { emailProofState, isLoginRequiredToVerify } from '../utils/emailProof';
import { Card } from '@/components/data-display/Card';
import { InfoRow } from '@/components/data-display/InfoRow';
import { Button } from '@/components/primitives/Button';
import { Switch } from '@/components/primitives/Switch';
import { staggerContainer, staggerItem } from '@/components/motion/transitions';
import {
  CopyIcon,
  CheckIcon,
  ShareIcon,
  PencilIcon,
  LinkIcon,
  UsersIcon,
} from '@/components/icons';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { ActionButton, ListRow, PageHeader, Section } from '@/components/page/PageKit';

/** Выбор из нескольких значений — пилюли вместо системного select. */
function ChoiceChips({
  label,
  options,
  value,
  format,
  onChange,
}: {
  label: string;
  options: number[];
  value: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-dark-400">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const on = option === value;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(option)}
              className={`h-9 min-w-11 rounded-full px-3 text-sm font-medium tabular-nums transition-colors ${
                on
                  ? 'bg-accent-500 text-dark-950'
                  : 'bg-[var(--bc-chip)] text-dark-200 hover:text-dark-50'
              }`}
            >
              {format(option)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function Profile() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const logout = useAuthStore((state) => state.logout);
  const queryClient = useQueryClient();
  const confirmDestructive = useDestructiveConfirm();
  const [logoutAllError, setLogoutAllError] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Inline email change flow
  const [changeEmailStep, setChangeEmailStep] = useState<'email' | 'code' | 'success' | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [changeCode, setChangeCode] = useState('');
  const [changeError, setChangeError] = useState<string | null>(null);
  const [resendCooldown, startResendCooldown] = useCountdown();
  const [verificationResendCooldown, startVerificationResendCooldown] = useCountdown();
  const newEmailInputRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  // Referral data
  const { data: referralInfo } = useQuery({
    queryKey: ['referral-info'],
    queryFn: referralApi.getReferralInfo,
  });

  const { data: referralTerms } = useQuery({
    queryKey: ['referral-terms'],
    queryFn: referralApi.getReferralTerms,
  });

  const { data: branding } = useQuery({
    queryKey: ['branding'],
    queryFn: brandingApi.getBranding,
    staleTime: 60000,
  });

  // Check if email auth is enabled
  const { data: emailAuthConfig } = useQuery<EmailAuthEnabled>({
    queryKey: ['email-auth-enabled'],
    queryFn: brandingApi.getEmailAuthEnabled,
    staleTime: 60000,
  });
  const isEmailAuthEnabled = emailAuthConfig?.enabled ?? true;
  const isEmailVerificationEnabled = emailAuthConfig?.verification_enabled ?? true;
  const emailState = user ? emailProofState(user) : 'none';

  // Главная реферальная ссылка — на бота: через него регистрируется
  // большинство. Без бота — ссылка на кабинет.
  const referralLink =
    referralInfo?.bot_referral_link ||
    (referralInfo?.referral_code
      ? `${window.location.origin}/login?ref=${referralInfo.referral_code}`
      : '');

  const copyReferralLink = () => {
    if (referralLink) {
      void copyToClipboard(referralLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const shareReferralLink = () => {
    if (!referralLink) return;
    const shareText = t('referral.shareMessage', {
      percent: referralInfo?.commission_percent || 0,
      botName: branding?.name || import.meta.env.VITE_APP_NAME || 'Cabinet',
    });

    if (navigator.share) {
      navigator
        .share({
          title: t('referral.title'),
          text: shareText,
          url: referralLink,
        })
        .catch(() => {});
      return;
    }

    const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${encodeURIComponent(shareText)}`;
    openTelegramLink(telegramUrl);
  };

  const resendVerificationMutation = useMutation({
    mutationFn: authApi.resendVerification,
    onSuccess: () => {
      setSuccess(t('profile.verificationResent'));
      setError(null);
      startVerificationResendCooldown(UI.RESEND_COOLDOWN_SEC);
    },
    onError: (err: unknown) => {
      setSuccess(null);
      if (isRateLimitedError(err)) {
        setError(t('profile.resendTooOften'));
        startVerificationResendCooldown(UI.RESEND_COOLDOWN_SEC);
        return;
      }
      setError(getLocalizedApiErrorMessage(err, t('common.error'), t));
      // Already confirmed elsewhere: show the current status.
      if (getApiErrorMessage(err, '') === 'Email is already verified') {
        authApi
          .getMe()
          .then(setUser)
          .catch(() => {});
      }
    },
  });

  // Email of an account with Telegram or a social login changes only from that sign-in.
  const [changeNeedsSignIn, setChangeNeedsSignIn] = useState(false);
  const signInAgain = () => {
    logout();
    navigate('/login', { replace: true, state: { from: '/profile' } });
  };

  // Email change mutations
  const requestEmailChangeMutation = useMutation({
    mutationFn: (emailAddr: string) => authApi.requestEmailChange(emailAddr),
    onSuccess: async (data) => {
      setChangeError(null);
      if (data.expires_in_minutes === 0) {
        // Unverified email was replaced directly
        setChangeEmailStep('success');
        const updatedUser = await authApi.getMe();
        setUser(updatedUser);
      } else {
        setChangeEmailStep('code');
        startResendCooldown(UI.RESEND_COOLDOWN_SEC);
      }
    },
    onError: (err: unknown) => {
      const detail = getApiErrorMessage(err, '');
      setChangeNeedsSignIn(isLoginRequiredToVerify(err));
      if (isLoginRequiredToVerify(err)) {
        setChangeError(getLocalizedApiErrorMessage(err, t('common.error'), t));
      } else if (detail.includes('already registered') || detail.includes('already in use')) {
        setChangeError(t('profile.changeEmail.emailAlreadyUsed'));
      } else if (detail.includes('same as current')) {
        setChangeError(t('profile.changeEmail.sameEmail'));
      } else if (detail.includes('rate limit') || detail.includes('too many')) {
        setChangeError(t('profile.changeEmail.tooManyRequests'));
      } else {
        setChangeError(getLocalizedApiErrorMessage(err, t('common.error'), t));
      }
    },
  });

  const verifyEmailChangeMutation = useMutation({
    mutationFn: async (verificationCode: string) => {
      const response = await authApi.verifyEmailChange(verificationCode);
      // The change ends every session; continue with the one issued for this client.
      applyReissuedSession(response.session);
      return response;
    },
    onSuccess: async () => {
      setChangeError(null);
      setChangeEmailStep('success');
      const updatedUser = await authApi.getMe();
      setUser(updatedUser);
      // Note: auth user lives in the zustand store, not in React Query —
      // the explicit setUser above IS the refresh. No ['user'] query exists.
    },
    onError: (err: unknown) => {
      const detail = getApiErrorMessage(err, '');
      setChangeNeedsSignIn(isLoginRequiredToVerify(err));
      if (isLoginRequiredToVerify(err)) {
        setChangeError(getLocalizedApiErrorMessage(err, t('common.error'), t));
      } else if (detail.includes('invalid') || detail.includes('wrong')) {
        setChangeError(t('profile.changeEmail.invalidCode'));
      } else if (detail.includes('expired')) {
        setChangeError(t('profile.changeEmail.codeExpired'));
      } else {
        setChangeError(getLocalizedApiErrorMessage(err, t('common.error'), t));
      }
    },
  });

  const logoutAllMutation = useMutation({
    mutationFn: authApi.logoutAll,
    onSuccess: () => {
      // The server has already ended this session too: only clear local state.
      logout({ skipServer: true });
      queryClient.clear();
      navigate('/login', { replace: true });
    },
    onError: (err: unknown) => {
      setLogoutAllError(getLocalizedApiErrorMessage(err, t('common.error'), t));
    },
  });

  const handleLogoutAll = async () => {
    setLogoutAllError(null);
    const confirmed = await confirmDestructive(
      t('profile.sessions.logoutAllConfirm'),
      t('profile.sessions.logoutAll'),
    );
    if (confirmed) logoutAllMutation.mutate();
  };

  // Auto-focus inputs on step change (skip on Telegram — keyboard hides bottom nav)
  const { platform: profilePlatform, openTelegramLink } = usePlatform();
  useEffect(() => {
    if (profilePlatform === 'telegram') return;
    const timer = setTimeout(() => {
      if (changeEmailStep === 'email') newEmailInputRef.current?.focus();
      else if (changeEmailStep === 'code') codeInputRef.current?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, [changeEmailStep, profilePlatform]);

  // Auto-close success after 3s
  useEffect(() => {
    if (changeEmailStep !== 'success') return;
    const timer = setTimeout(() => resetChangeEmail(), 3000);
    return () => clearTimeout(timer);
  }, [changeEmailStep]);

  const resetChangeEmail = () => {
    setChangeEmailStep(null);
    setNewEmail('');
    setChangeCode('');
    setChangeError(null);
    startResendCooldown(0);
  };

  const handleSendChangeCode = () => {
    setChangeError(null);
    if (!newEmail.trim()) {
      setChangeError(t('profile.emailRequired'));
      return;
    }
    if (!isValidEmail(newEmail.trim())) {
      setChangeError(t('profile.invalidEmail'));
      return;
    }
    if (user?.email && newEmail.toLowerCase().trim() === user.email.toLowerCase()) {
      setChangeError(t('profile.changeEmail.sameEmail'));
      return;
    }
    requestEmailChangeMutation.mutate(newEmail.trim());
  };

  const handleVerifyChangeCode = () => {
    setChangeError(null);
    if (!changeCode.trim()) {
      setChangeError(t('profile.changeEmail.enterCode'));
      return;
    }
    if (changeCode.trim().length < 4) {
      setChangeError(t('profile.changeEmail.invalidCode'));
      return;
    }
    verifyEmailChangeMutation.mutate(changeCode.trim());
  };

  const handleResendChangeCode = () => {
    if (resendCooldown > 0) return;
    requestEmailChangeMutation.mutate(newEmail.trim());
  };

  const { data: notificationSettings, isLoading: notificationsLoading } = useQuery({
    queryKey: ['notification-settings'],
    queryFn: notificationsApi.getSettings,
  });

  const updateNotificationsMutation = useMutation({
    mutationFn: notificationsApi.updateSettings,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-settings'] });
    },
  });

  const handleNotificationToggle = (key: keyof NotificationSettings, value: boolean) => {
    const update: NotificationSettingsUpdate = { [key]: value };
    updateNotificationsMutation.mutate(update);
  };

  const handleNotificationValue = (key: keyof NotificationSettings, value: number) => {
    const update: NotificationSettingsUpdate = { [key]: value };
    updateNotificationsMutation.mutate(update);
  };

  return (
    <motion.div
      className="space-y-4"
      variants={staggerContainer}
      initial="initial"
      animate="animate"
    >
      <motion.div variants={staggerItem}>
        <PageHeader title={t('profile.title')} />
      </motion.div>

      {/* Плитка аккаунта — как плитка статуса на главной: кто вы, без таблицы. */}
      <motion.div variants={staggerItem}>
        <section aria-label={t('profile.accountInfo')} className="bento-card">
          <div className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent-500/15 text-[22px] font-extrabold text-accent-400"
            >
              {(displayName(user) || '?').trim().charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="truncate text-[22px] font-extrabold tracking-[-0.02em] text-dark-50">
                {displayName(user)}
              </div>
              {user?.username && (
                <div className="truncate text-[15px] text-dark-300">@{user.username}</div>
              )}
            </div>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-dark-700/40 pt-4 text-[13px]">
            {user?.telegram_id != null && (
              <div className="min-w-0">
                <dt className="text-dark-400">{t('profile.telegramId')}</dt>
                <dd className="mt-0.5 truncate text-[15px] font-semibold text-dark-50 tabular-nums">
                  {user.telegram_id}
                </dd>
              </div>
            )}
            <div className="min-w-0">
              <dt className="text-dark-400">{t('profile.registeredAt')}</dt>
              <dd className="mt-0.5 text-[15px] font-semibold text-dark-50 tabular-nums">
                {user?.created_at ? new Date(user.created_at).toLocaleDateString(uiLocale()) : '—'}
              </dd>
            </div>
          </dl>
        </section>
      </motion.div>

      {/* Connected Accounts Link */}
      <motion.div variants={staggerItem}>
        <Section>
          <ListRow
            to="/profile/accounts"
            icon={<LinkIcon />}
            iconTone="accent"
            title={t('profile.accounts.goToAccounts')}
            subtitle={t('profile.accounts.subtitle')}
            chevron
          />
        </Section>
      </motion.div>

      {/* Referral Link Widget — self-animated: mounts after the referral queries
          resolve, when the parent stagger orchestration has already finished and
          would leave it stuck at opacity 0 */}
      {referralTerms?.is_enabled && referralLink && (
        <motion.div variants={staggerItem} initial="initial" animate="animate">
          <Section>
            <ListRow
              to="/referral"
              icon={<UsersIcon />}
              iconTone="accent"
              title={t('nav.referral')}
              subtitle={t('referral.shareHint', { percent: referralInfo?.commission_percent || 0 })}
              chevron
            />
            <div className="mt-4 flex gap-2">
              <ActionButton
                kind={copied ? 'secondary' : 'neutral'}
                tone="success"
                onClick={copyReferralLink}
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? t('referral.copied') : t('referral.copyLink')}
              </ActionButton>
              <ActionButton kind="neutral" className="grow-0" onClick={shareReferralLink}>
                <ShareIcon />
                <span className="hidden sm:inline">{t('referral.shareButton')}</span>
                <span className="sr-only sm:hidden">{t('referral.shareButton')}</span>
              </ActionButton>
            </div>
          </Section>
        </motion.div>
      )}

      {/* Email Section - only show when email auth is enabled */}
      {isEmailAuthEnabled && (
        <motion.div variants={staggerItem}>
          <Card>
            <h2 className="mb-6 text-[17px] font-bold tracking-[-0.01em] text-dark-50">
              {t('profile.emailAuth')}
            </h2>

            {user?.email ? (
              <div className="space-y-4">
                <InfoRow
                  divider
                  label={t('profile.accounts.providers.email')}
                  value={
                    <>
                      <span>{user.email}</span>
                      {emailState === 'proven' ? (
                        <span className="badge-success">{t('profile.verified')}</span>
                      ) : emailState === 'notProven' ? (
                        <span className="badge-warning">{t('profile.emailNotProven')}</span>
                      ) : isEmailVerificationEnabled ? (
                        <span className="badge-warning">{t('profile.notVerified')}</span>
                      ) : null}
                    </>
                  }
                />

                {!user.email_verified && isEmailVerificationEnabled && (
                  <div className="rounded-linear border border-warning-500/30 bg-warning-500/10 p-4">
                    <p className="mb-4 text-sm text-warning-400">
                      {t('profile.verificationRequired')}
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        onClick={() => resendVerificationMutation.mutate()}
                        loading={resendVerificationMutation.isPending}
                        disabled={verificationResendCooldown > 0}
                      >
                        {verificationResendCooldown > 0
                          ? t('profile.resendIn', { seconds: verificationResendCooldown })
                          : t('profile.resendVerification')}
                      </Button>
                      <Button variant="secondary" onClick={() => setChangeEmailStep('email')}>
                        <PencilIcon className="h-4 w-4" />
                        {t('profile.changeEmail.button')}
                      </Button>
                    </div>
                  </div>
                )}

                {emailState === 'notProven' && isEmailVerificationEnabled && (
                  <div className="rounded-linear border border-warning-500/30 bg-warning-500/10 p-4">
                    <p className="mb-4 text-sm text-warning-400">
                      {t('profile.emailNotProvenHint')}
                    </p>
                    <Button
                      onClick={() => resendVerificationMutation.mutate()}
                      loading={resendVerificationMutation.isPending}
                      disabled={verificationResendCooldown > 0}
                    >
                      {verificationResendCooldown > 0
                        ? t('profile.resendIn', { seconds: verificationResendCooldown })
                        : t('profile.confirmEmail')}
                    </Button>
                  </div>
                )}

                {user.email_verified && (
                  // Кнопка не сжимается в две строки: не хватает места — уходит под текст.
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="min-w-0 flex-1 basis-48 text-sm text-dark-400">
                      {t('profile.canLoginWithEmail')}
                    </p>
                    <Button
                      variant="secondary"
                      className="shrink-0 whitespace-nowrap"
                      onClick={() => setChangeEmailStep('email')}
                    >
                      <PencilIcon className="h-4 w-4" />
                      {t('profile.changeEmail.button')}
                    </Button>
                  </div>
                )}

                {/* Inline email change flow */}
                <AnimatePresence>
                  {changeEmailStep === 'email' && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-3 border-t border-dark-800/50 pt-4">
                        <label className="block text-sm font-medium text-dark-400">
                          {t('profile.changeEmail.newEmail')}
                        </label>
                        <input
                          ref={newEmailInputRef}
                          type="email"
                          value={newEmail}
                          onChange={(e) => setNewEmail(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSendChangeCode();
                            }
                          }}
                          placeholder="new@email.com"
                          className="input w-full"
                          autoComplete="email"
                        />
                        {changeError && <p className="text-sm text-error-400">{changeError}</p>}
                        {changeError && changeNeedsSignIn && (
                          <Button variant="secondary" onClick={signInAgain}>
                            {t('emailVerification.signInAgain')}
                          </Button>
                        )}
                        <div className="flex flex-wrap items-center gap-3">
                          <Button
                            onClick={handleSendChangeCode}
                            loading={requestEmailChangeMutation.isPending}
                            disabled={!newEmail.trim()}
                          >
                            {t('profile.changeEmail.sendCode')}
                          </Button>
                          <Button variant="secondary" onClick={resetChangeEmail}>
                            {t('common.cancel')}
                          </Button>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {changeEmailStep === 'code' && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-3 border-t border-dark-800/50 pt-4">
                        <div className="rounded-linear border border-accent-500/30 bg-accent-500/10 p-3">
                          <p className="text-sm text-accent-400">
                            {t('profile.changeEmail.codeSentTo', { email: newEmail })}
                          </p>
                        </div>
                        <label className="block text-sm font-medium text-dark-400">
                          {t('profile.changeEmail.verificationCode')}
                        </label>
                        <input
                          ref={codeInputRef}
                          type="text"
                          inputMode="numeric"
                          value={changeCode}
                          onChange={(e) => setChangeCode(e.target.value.replace(/\D/g, ''))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleVerifyChangeCode();
                            }
                          }}
                          placeholder="000000"
                          maxLength={6}
                          className="input w-full text-center text-2xl tracking-[0.5em]"
                          autoComplete="one-time-code"
                        />
                        {changeError && <p className="text-sm text-error-400">{changeError}</p>}
                        {changeError && changeNeedsSignIn && (
                          <Button variant="secondary" onClick={signInAgain}>
                            {t('emailVerification.signInAgain')}
                          </Button>
                        )}
                        {/* Три действия на телефон в строку не влезают — переносятся. */}
                        <div className="flex flex-wrap items-center gap-3">
                          <Button
                            onClick={handleVerifyChangeCode}
                            loading={verifyEmailChangeMutation.isPending}
                            disabled={!changeCode.trim()}
                          >
                            {t('profile.changeEmail.verify')}
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={() => {
                              setChangeEmailStep('email');
                              setChangeCode('');
                              setChangeError(null);
                            }}
                          >
                            {t('common.back')}
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={handleResendChangeCode}
                            disabled={resendCooldown > 0 || requestEmailChangeMutation.isPending}
                          >
                            {resendCooldown > 0
                              ? t('profile.changeEmail.resendIn', { seconds: resendCooldown })
                              : t('profile.changeEmail.resendCode')}
                          </Button>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {changeEmailStep === 'success' && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-dark-800/50 pt-4">
                        <div className="flex items-center gap-3 rounded-linear border border-success-500/30 bg-success-500/10 p-4">
                          <CheckIcon />
                          <div>
                            <p className="font-medium text-success-400">
                              {t('profile.changeEmail.success')}
                            </p>
                            <p className="text-sm text-dark-400">{newEmail}</p>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-dark-400">{t('profile.linkEmailDescription')}</p>
                <Button variant="primary" onClick={() => navigate('/profile/accounts')}>
                  {t('profile.linkEmail')}
                </Button>
              </div>
            )}

            {(error || success) && user?.email && (
              <div className="mt-4">
                {error && (
                  <div className="rounded-linear border border-error-500/30 bg-error-500/10 p-4 text-sm text-error-400">
                    {error}
                  </div>
                )}
                {success && (
                  <div className="rounded-linear border border-success-500/30 bg-success-500/10 p-4 text-sm text-success-400">
                    {success}
                  </div>
                )}
              </div>
            )}
          </Card>
        </motion.div>
      )}

      {/* Notification Settings */}
      <motion.div variants={staggerItem}>
        <Card>
          <h2 className="mb-6 text-[17px] font-bold tracking-[-0.01em] text-dark-50">
            {t('profile.notifications.title')}
          </h2>

          {notificationsLoading ? (
            <SkeletonGroup className="space-y-3">
              <Skeleton variant="card" count={3} className="h-16" />
            </SkeletonGroup>
          ) : notificationSettings ? (
            <div className="space-y-6">
              {/* Subscription Expiry */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-dark-100">
                      {t('profile.notifications.subscriptionExpiry')}
                    </p>
                    <p className="text-sm text-dark-400">
                      {t('profile.notifications.subscriptionExpiryDesc')}
                    </p>
                  </div>
                  <Switch
                    checked={notificationSettings.subscription_expiry_enabled}
                    onCheckedChange={(checked) =>
                      handleNotificationToggle('subscription_expiry_enabled', checked)
                    }
                  />
                </div>
                {notificationSettings.subscription_expiry_enabled && (
                  <ChoiceChips
                    label={t('profile.notifications.daysBeforeExpiry')}
                    options={[1, 2, 3, 5, 7, 14]}
                    value={notificationSettings.subscription_expiry_days}
                    format={(d) => String(d)}
                    onChange={(v) => handleNotificationValue('subscription_expiry_days', v)}
                  />
                )}
              </div>

              {/* Traffic Warning */}
              <div className="space-y-3 border-t border-dark-800/50 pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-dark-100">
                      {t('profile.notifications.trafficWarning')}
                    </p>
                    <p className="text-sm text-dark-400">
                      {t('profile.notifications.trafficWarningDesc')}
                    </p>
                  </div>
                  <Switch
                    checked={notificationSettings.traffic_warning_enabled}
                    onCheckedChange={(checked) =>
                      handleNotificationToggle('traffic_warning_enabled', checked)
                    }
                  />
                </div>
                {notificationSettings.traffic_warning_enabled && (
                  <ChoiceChips
                    label={t('profile.notifications.atPercent')}
                    options={[50, 70, 80, 90, 95]}
                    value={notificationSettings.traffic_warning_percent}
                    format={(p) => `${p}%`}
                    onChange={(v) => handleNotificationValue('traffic_warning_percent', v)}
                  />
                )}
              </div>

              {/* Balance Low */}
              <div className="space-y-3 border-t border-dark-800/50 pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-dark-100">
                      {t('profile.notifications.balanceLow')}
                    </p>
                    <p className="text-sm text-dark-400">
                      {t('profile.notifications.balanceLowDesc')}
                    </p>
                  </div>
                  <Switch
                    checked={notificationSettings.balance_low_enabled}
                    onCheckedChange={(checked) =>
                      handleNotificationToggle('balance_low_enabled', checked)
                    }
                  />
                </div>
                {notificationSettings.balance_low_enabled && (
                  <div className="flex items-center gap-3 pl-4">
                    <span className="text-sm text-dark-400">
                      {t('profile.notifications.threshold')}
                    </span>
                    <input
                      type="number"
                      value={notificationSettings.balance_low_threshold}
                      onChange={(e) =>
                        handleNotificationValue('balance_low_threshold', Number(e.target.value))
                      }
                      min={0}
                      className="input w-24 py-1"
                    />
                  </div>
                )}
              </div>

              {/* News */}
              <div className="flex items-center justify-between border-t border-dark-800/50 pt-6">
                <div>
                  <p className="font-medium text-dark-100">{t('profile.notifications.news')}</p>
                  <p className="text-sm text-dark-400">{t('profile.notifications.newsDesc')}</p>
                </div>
                <Switch
                  checked={notificationSettings.news_enabled}
                  onCheckedChange={(checked) => handleNotificationToggle('news_enabled', checked)}
                />
              </div>

              {/* Promo Offers */}
              <div className="flex items-center justify-between border-t border-dark-800/50 pt-6">
                <div>
                  <p className="font-medium text-dark-100">
                    {t('profile.notifications.promoOffers')}
                  </p>
                  <p className="text-sm text-dark-400">
                    {t('profile.notifications.promoOffersDesc')}
                  </p>
                </div>
                <Switch
                  checked={notificationSettings.promo_offers_enabled}
                  onCheckedChange={(checked) =>
                    handleNotificationToggle('promo_offers_enabled', checked)
                  }
                />
              </div>
            </div>
          ) : (
            <p className="text-dark-400">{t('profile.notifications.unavailable')}</p>
          )}
        </Card>
      </motion.div>

      {/* ─── Сеансы ─── */}
      <motion.div variants={staggerItem}>
        <Card>
          <h2 className="mb-2 text-[17px] font-bold tracking-[-0.01em] text-dark-50">
            {t('profile.sessions.title')}
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 basis-48 text-sm text-dark-400">
              {t('profile.sessions.logoutAllDescription')}
            </p>
            <Button
              variant="secondary"
              className="shrink-0 whitespace-nowrap"
              onClick={handleLogoutAll}
              loading={logoutAllMutation.isPending}
            >
              {t('profile.sessions.logoutAll')}
            </Button>
          </div>
          {logoutAllError && (
            <p role="alert" className="mt-3 text-sm text-error-400">
              {logoutAllError}
            </p>
          )}
        </Card>
      </motion.div>

      {/* ─── Документы ─── */}
      <motion.div variants={staggerItem}>
        <Card>
          <h2 className="mb-4 text-[17px] font-bold tracking-[-0.01em] text-dark-50">
            {t('profile.documents')}
          </h2>
          <LegalDocumentLinks />
        </Card>
      </motion.div>
    </motion.div>
  );
}
