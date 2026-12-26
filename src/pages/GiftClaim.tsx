import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { landingApi, type GiftClaimResult } from '../api/landings';
import { giftApi } from '../api/gift';
import { useAuthStore } from '../store/auth';
import { useAutoLogin, useRetainedAutoLoginToken } from '../hooks/useAutoLogin';

import { copyToClipboard } from '@/utils/clipboard';
import { Spinner } from '@/components/ui/Spinner';
import { AnimatedCheckmark } from '@/components/ui/AnimatedCheckmark';
import { cn } from '@/lib/utils';
import { CheckCircleIcon, CheckIcon, CopyIcon, GiftIcon } from '@/components/icons';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { TariffChoicePrompt } from '@/components/subscription/TariffChoicePrompt';
import {
  tariffChoiceFromError,
  type AccountTariffChoiceAnswer,
  type PublicTariffChoiceAnswer,
  type TariffChoiceSubscription,
} from '@/utils/tariffChoice';

const MAX_POLL_MS = 10 * 60 * 1000; // poll an unsettled payment for up to 10 min

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-dark-950 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-dark-800/50 bg-dark-900/50 p-6 sm:p-8">
        {children}
      </div>
    </div>
  );
}

export default function GiftClaim() {
  const { token } = useParams<{ token: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const startedAt = useRef(Date.now());

  const [email, setEmail] = useState('');
  const [showEmail, setShowEmail] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [result, setResult] = useState<GiftClaimResult | null>(null);
  // Мультитариф: тариф подарка у этого аккаунта уже есть — куда активировать.
  // Страница публичная: подписки аккаунта не показываются, только сам вопрос.
  const [tariffChoice, setTariffChoice] = useState(false);
  const [copied, setCopied] = useState(false);
  // The claim response carries the auto-login token once (single use, 15 minutes).
  const autoLoginToken = useRetainedAutoLoginToken(result?.auto_login_token);
  const autoLogin = useAutoLogin();
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginFailed, setLoginFailed] = useState(false);

  const signInWithToken = async (value: string) => {
    setIsLoggingIn(true);
    setLoginFailed(false);
    const outcome = await autoLogin(value);
    if (outcome === 'signed-in') {
      navigate('/', { replace: true });
      return;
    }
    setIsLoggingIn(false);
    if (outcome === 'expired') {
      // The token was used or has expired: sign in the usual way.
      navigate('/login');
      return;
    }
    setLoginFailed(true);
  };

  const {
    data: gift,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['gift-claim', token],
    queryFn: () => landingApi.getGiftClaim(token!),
    enabled: !!token,
    retry: 1,
    // Poll only while the payment is still settling (not yet claimable / terminal).
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return 3000;
      if (Date.now() - startedAt.current > MAX_POLL_MS) return false;
      const settled = data.is_claimable || data.status === 'delivered' || data.status === 'failed';
      return settled ? false : 3000;
    },
  });

  const claimMutation = useMutation({
    mutationFn: (answer?: PublicTariffChoiceAnswer) =>
      landingApi.claimGift(token!, email.trim(), answer),
    onSuccess: (res) => {
      setTariffChoice(false);
      setResult(res);
      // One-click cabinet login for a fresh email account; otherwise show the link.
      if (res.auto_login_token) void signInWithToken(res.auto_login_token);
    },
    onError: (err) => {
      if (tariffChoiceFromError(err) !== null) {
        setTariffChoice(true);
        return;
      }
      setClaimError(
        getLocalizedApiErrorMessage(
          err,
          t('landing.giftClaim.error', 'Could not activate the gift.'),
          t,
        ),
      );
    },
  });

  // Signed-in owner of the existing account: the gift link token is the gift code.
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const [signedInActivated, setSignedInActivated] = useState(false);
  const [signedInError, setSignedInError] = useState<string | null>(null);
  // Signed in, the tariff is already live: the backend lists the owner's subscriptions of it.
  const [signedInChoice, setSignedInChoice] = useState<TariffChoiceSubscription[] | null>(null);
  const activateSignedInMutation = useMutation({
    mutationFn: (answer?: AccountTariffChoiceAnswer) =>
      giftApi.activateGiftCode(token ?? '', answer),
    onSuccess: () => {
      setSignedInError(null);
      setSignedInChoice(null);
      setSignedInActivated(true);
    },
    onError: (err) => {
      const choice = tariffChoiceFromError(err);
      if (choice !== null) {
        setSignedInError(null);
        setSignedInChoice(choice);
        return;
      }
      setSignedInError(getLocalizedApiErrorMessage(err, t('gift.activateError'), t));
    },
  });

  const signedInChoicePrompt = signedInChoice !== null && (
    <TariffChoicePrompt
      subscriptions={signedInChoice}
      busy={activateSignedInMutation.isPending}
      onAnswer={(answer) => activateSignedInMutation.mutate(answer)}
    />
  );

  const signedInActivateButton = (
    <button
      type="button"
      className="btn-primary flex w-full items-center justify-center gap-2"
      disabled={activateSignedInMutation.isPending}
      onClick={() => activateSignedInMutation.mutate(undefined)}
    >
      {activateSignedInMutation.isPending && <Spinner className="h-4 w-4" />}
      {t('gift.activateSignedIn')}
    </button>
  );

  const willReplace = gift?.status === 'pending_activation';

  const handleCopyLink = async () => {
    const url = result?.subscription_url;
    if (!url) return;
    try {
      await copyToClipboard(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  const periodLabel = useMemo(() => {
    const days = gift?.period_days;
    if (!days) return '';
    return `${days} ${t('gift.days', 'days')}`;
  }, [gift?.period_days, t]);

  if (isLoading) {
    return (
      <Shell>
        <SkeletonGroup className="flex flex-col items-center gap-5 text-center [overflow-wrap:anywhere]">
          <Skeleton className="h-10 w-10" />
          <div className="w-full space-y-2">
            <Skeleton className="mx-auto h-7 w-48" />
            <Skeleton className="mx-auto h-5 w-56" />
          </div>
          <Skeleton variant="card" className="h-20 w-full" />
        </SkeletonGroup>
      </Shell>
    );
  }

  // 404 / unknown gift
  if (error || !gift || !gift.is_gift) {
    return (
      <Shell>
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <h1 className="text-lg font-semibold text-dark-50">
            {t('landing.giftClaim.notFoundTitle', 'Gift not found')}
          </h1>
          <p className="text-sm text-dark-400">
            {t(
              'landing.giftClaim.notFoundDesc',
              'This gift link is invalid or no longer available.',
            )}
          </p>
        </div>
      </Shell>
    );
  }

  // Accepted from the signed-in session (the gift may already read as delivered).
  if (signedInActivated) {
    return (
      <Shell>
        <div className="flex flex-col items-center gap-4 py-4 text-center [overflow-wrap:anywhere]">
          <CheckCircleIcon className="h-14 w-14 text-success-400" />
          <h1 className="text-xl font-bold text-dark-50">{t('gift.activateSuccess')}</h1>
          <p className="text-sm text-dark-400">{t('gift.activateSuccessDesc')}</p>
          <button
            type="button"
            className="btn-primary w-full"
            onClick={() => navigate('/', { replace: true })}
          >
            {t('landing.goToCabinet')}
          </button>
        </div>
      </Shell>
    );
  }

  // Already activated
  if (gift.status === 'delivered' && !result) {
    return (
      <Shell>
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <CheckCircleIcon className="h-14 w-14 text-success-400" />
          <h1 className="text-xl font-bold text-dark-50">
            {t('landing.giftClaim.alreadyTitle', 'Gift already activated')}
          </h1>
          <p className="text-sm text-dark-400">
            {t('landing.giftClaim.alreadyDesc', 'This gift has already been claimed.')}
          </p>
        </div>
      </Shell>
    );
  }

  // Payment failed/expired → tell the recipient instead of spinning forever
  if (gift.status === 'failed' || gift.status === 'expired') {
    return (
      <Shell>
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <h1 className="text-lg font-semibold text-dark-50">
            {t('landing.giftClaim.failedTitle', 'Gift unavailable')}
          </h1>
          <p className="text-sm text-dark-400">
            {gift.refunded
              ? t('apiErrors.purchaseRefunded')
              : t(
                  'landing.giftClaim.failedDesc',
                  'The payment for this gift did not go through, so it cannot be activated.',
                )}
          </p>
        </div>
      </Shell>
    );
  }

  // The email belongs to an existing account: its owner accepts the gift after signing in.
  if (result?.account_login_required) {
    return (
      <Shell>
        <div className="flex flex-col items-center gap-4 py-4 text-center [overflow-wrap:anywhere]">
          <h1 className="text-xl font-bold text-dark-50">
            {t('landing.accountLoginRequiredTitle')}
          </h1>
          <p className="text-sm text-dark-400">{t('gift.accountLoginRequired')}</p>
          {isAuthenticated ? (
            signedInChoicePrompt || signedInActivateButton
          ) : (
            <div className="flex w-full flex-col gap-3">
              <button
                type="button"
                className="btn-primary w-full"
                onClick={() => navigate('/login', { state: { from: `/buy/gift/${token}` } })}
              >
                {t('landing.signIn')}
              </button>
              {gift.bot_claim_link && (
                <a
                  href={gift.bot_claim_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary w-full text-center"
                >
                  {t('landing.openBot')}
                </a>
              )}
            </div>
          )}
          {signedInError && <p className="text-sm text-error-400">{signedInError}</p>}
        </div>
      </Shell>
    );
  }

  // Successful web claim → show connection link
  if (result) {
    return (
      <Shell>
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex flex-col items-center gap-5 text-center [overflow-wrap:anywhere]"
        >
          <AnimatedCheckmark />
          <h1 className="text-xl font-bold text-dark-50">
            {t('landing.giftClaim.successTitle', 'Gift activated!')}
          </h1>
          {autoLoginToken && (
            <>
              <button
                type="button"
                onClick={() => void signInWithToken(autoLoginToken)}
                disabled={isLoggingIn}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 px-4 py-3 text-sm font-bold text-on-accent transition-all hover:bg-accent-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoggingIn ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    {t('landing.autoLoginProcessing')}
                  </>
                ) : (
                  t('landing.goToCabinet')
                )}
              </button>
              {loginFailed && (
                <p role="alert" className="text-xs text-error-400">
                  {t('landing.autoLoginFailed')}
                </p>
              )}
            </>
          )}
          {result.subscription_url && (
            <>
              <p className="text-sm text-dark-300">
                {t('landing.giftClaim.connectDesc', 'Use this link to connect:')}
              </p>
              <p className="w-full select-all truncate rounded-lg bg-dark-900/60 px-3 py-2 text-sm text-accent-400">
                {result.subscription_url}
              </p>
              <button
                type="button"
                onClick={handleCopyLink}
                className={cn(
                  'flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition-all active:scale-[0.98]',
                  copied
                    ? 'bg-success-500/20 text-success-400'
                    : 'bg-accent-500 text-on-accent hover:bg-accent-400',
                )}
              >
                {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
                {copied
                  ? t('common.copied', 'Copied!')
                  : t('landing.giftClaim.copyLink', 'Copy link')}
              </button>
            </>
          )}
        </motion.div>
      </Shell>
    );
  }

  // Payment still settling
  if (!gift.is_claimable) {
    return (
      <Shell>
        <div className="flex flex-col items-center gap-4 py-6 text-center">
          <Spinner className="h-12 w-12 border-[3px]" />
          <h1 className="text-lg font-semibold text-dark-50">
            {t('landing.giftClaim.pendingTitle', 'Almost ready...')}
          </h1>
          <p className="text-sm text-dark-400">
            {t(
              'landing.giftClaim.pendingDesc',
              'The payment is still being confirmed. This page will update automatically.',
            )}
          </p>
        </div>
      </Shell>
    );
  }

  // Claimable — offer Telegram + web arms
  return (
    <Shell>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col items-center gap-5 text-center [overflow-wrap:anywhere]"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-500/10 text-accent-400">
          <GiftIcon className="h-7 w-7" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-dark-50">
            {t('landing.giftClaim.title', 'You have a gift!')}
          </h1>
          {gift.tariff_name && (
            <p className="mt-1 text-sm text-dark-300">
              {gift.tariff_name}
              {periodLabel ? ` — ${periodLabel}` : ''}
            </p>
          )}
        </div>

        {gift.gift_message && (
          <div className="w-full rounded-xl border border-dark-700/30 bg-dark-800/40 p-4 text-left">
            <p className="text-sm italic text-dark-200">&ldquo;{gift.gift_message}&rdquo;</p>
          </div>
        )}

        {willReplace && (
          <p className="w-full rounded-lg border border-warning-500/20 bg-warning-500/5 p-3 text-xs text-warning-400">
            {t(
              'landing.giftClaim.replaceWarning',
              'You already have a subscription — activating this gift will replace it.',
            )}
          </p>
        )}

        {/* Telegram arm */}
        {gift.bot_claim_link && (
          <a
            href={gift.bot_claim_link}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 px-6 py-3.5 text-sm font-bold text-on-accent shadow-lg shadow-accent-500/25 transition-all hover:bg-accent-400 active:scale-[0.98]"
          >
            {t('landing.giftClaim.activateTelegram', 'Activate in Telegram')}
          </a>
        )}

        {/* Signed-in arm: the gift link token is the gift code of this account. */}
        {isAuthenticated && (
          <div className="flex w-full flex-col gap-2">
            {signedInChoicePrompt || (
              <button
                type="button"
                className="btn-secondary flex w-full items-center justify-center gap-2"
                disabled={activateSignedInMutation.isPending}
                onClick={() => activateSignedInMutation.mutate(undefined)}
              >
                {activateSignedInMutation.isPending && <Spinner className="h-4 w-4" />}
                {t('gift.activateSignedIn')}
              </button>
            )}
            {signedInError && <p className="text-sm text-error-400">{signedInError}</p>}
          </div>
        )}

        {/* Web/email arm */}
        {!showEmail ? (
          <button
            type="button"
            onClick={() => setShowEmail(true)}
            className="w-full rounded-xl border border-dark-700/50 px-6 py-3 text-sm font-medium text-dark-200 transition-colors hover:bg-dark-800/50"
          >
            {t('landing.giftClaim.activateWeb', 'Activate by email')}
          </button>
        ) : (
          <div className="w-full space-y-3 text-left">
            <label htmlFor="claim-email" className="block text-sm font-medium text-dark-200">
              {t('landing.giftClaim.emailLabel', 'Your email')}
            </label>
            <input
              id="claim-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setClaimError(null);
                setTariffChoice(false);
              }}
              placeholder="email@example.com"
              className="w-full rounded-xl border border-dark-700/50 bg-dark-800/50 px-4 py-3 text-sm text-dark-50 placeholder-dark-500 outline-none focus:border-accent-500/50 focus:ring-1 focus:ring-accent-500/25"
            />
            {claimError && <p className="text-sm text-error-400">{claimError}</p>}
            {tariffChoice && (
              <TariffChoicePrompt
                busy={claimMutation.isPending}
                onAnswer={(answer) => claimMutation.mutate(answer)}
              />
            )}
            <button
              type="button"
              disabled={!isValidEmail(email) || claimMutation.isPending}
              onClick={() => claimMutation.mutate(undefined)}
              className={cn(
                'flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-bold transition-all',
                isValidEmail(email) && !claimMutation.isPending
                  ? 'bg-accent-500 text-on-accent hover:bg-accent-400 active:scale-[0.98]'
                  : 'cursor-not-allowed bg-dark-800 text-dark-500',
              )}
            >
              {claimMutation.isPending ? (
                <Spinner className="h-5 w-5 border-2" />
              ) : (
                t('landing.giftClaim.claimNow', 'Get my gift')
              )}
            </button>
          </div>
        )}
      </motion.div>
    </Shell>
  );
}
