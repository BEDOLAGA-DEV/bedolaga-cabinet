import { useState, useCallback, useRef, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { landingApi, type PurchaseStatus } from '../api/landings';
import { useAuthStore } from '../store/auth';
import { useOwnerPurchaseActivation } from '../hooks/useOwnerPurchaseActivation';
import { TariffChoicePrompt } from '@/components/subscription/TariffChoicePrompt';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { getApiErrorCode } from '../utils/api-error';
import { useAutoLogin, useRetainedAutoLoginToken } from '../hooks/useAutoLogin';
import { copyToClipboard } from '../utils/clipboard';
import { CheckIcon, ClipboardIcon, ClockIcon, ExclamationIcon } from '@/components/icons';
import { Spinner } from '@/components/ui/Spinner';
import { AnimatedCheckmark } from '@/components/ui/AnimatedCheckmark';
import { AnimatedCrossmark } from '@/components/ui/AnimatedCrossmark';
import { cn } from '../lib/utils';
import { tariffChoiceFromError, type PublicTariffChoiceAnswer } from '@/utils/tariffChoice';

const MAX_POLL_MS = 10 * 60 * 1000; // 10 minutes

function PendingState() {
  const { t } = useTranslation();

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-6 text-center"
    >
      <Spinner className="h-16 w-16 border-[3px]" />
      <div>
        <h1 className="text-xl font-bold text-dark-50">
          {t('landing.awaitingPayment', 'Awaiting payment')}
        </h1>
        <p className="mt-2 text-sm text-dark-400">{t('landing.awaitingPaymentDesc')}</p>
      </div>
    </motion.div>
  );
}

function CopyableField({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    try {
      await copyToClipboard(value);
      setCopied(true);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard write failed silently
    }
  }, [value]);

  return (
    <div className="flex items-center gap-2 rounded-xl bg-dark-800/50 px-4 py-3">
      <div className="min-w-0 flex-1 text-left">
        <p className="text-xs text-dark-400">{label}</p>
        <p className="mt-0.5 break-all font-mono text-sm text-dark-100">{value}</p>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className={cn(
          'shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
          copied
            ? 'bg-success-500/10 text-success-500'
            : 'bg-dark-700/50 text-dark-300 hover:bg-dark-600/50',
        )}
      >
        {copied ? t('landing.copied', 'Copied!') : t('landing.copy', 'Copy')}
      </button>
    </div>
  );
}

function CabinetCredentialsState({
  cabinetEmail,
  cabinetPassword,
  autoLoginToken,
  tariffName,
  periodDays,
}: {
  cabinetEmail: string;
  cabinetPassword: string | null;
  autoLoginToken: string | null;
  tariffName: string | null;
  periodDays: number | null;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const autoLogin = useAutoLogin();
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState(false);

  const handleGoToCabinet = useCallback(async () => {
    if (!autoLoginToken) {
      navigate('/login');
      return;
    }
    setIsLoggingIn(true);
    setLoginError(false);
    const outcome = await autoLogin(autoLoginToken);
    if (outcome === 'signed-in') {
      navigate('/');
    } else if (outcome === 'expired') {
      // Single use, 15 minutes: past that, sign in with the email and password.
      navigate('/login');
    } else {
      setLoginError(true);
      setIsLoggingIn(false);
    }
  }, [autoLoginToken, autoLogin, navigate]);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-6 text-center"
    >
      <AnimatedCheckmark />

      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-dark-50">{t('landing.cabinetReady')}</h1>
        {tariffName && periodDays !== null && (
          <p className="mt-1 text-sm text-dark-300">
            {tariffName} — {periodDays} {t('landing.daysAccess')}
          </p>
        )}
      </div>

      {/* Credentials */}
      <div className="w-full space-y-3">
        <CopyableField label={t('landing.cabinetEmail')} value={cabinetEmail} />
        {cabinetPassword && (
          <CopyableField label={t('landing.cabinetPassword')} value={cabinetPassword} />
        )}
        {cabinetPassword && <p className="text-xs text-dark-400">{t('landing.saveCredentials')}</p>}
        {!cabinetPassword && (
          <p className="text-xs text-dark-400">{t('landing.credentialsSentToEmail')}</p>
        )}
      </div>

      {/* Go to Cabinet button */}
      <button
        type="button"
        onClick={handleGoToCabinet}
        disabled={isLoggingIn}
        className={cn(
          'flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-medium text-white transition-colors',
          isLoggingIn ? 'cursor-not-allowed bg-accent-500/50' : 'bg-accent-500 hover:bg-accent-400',
        )}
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
      {loginError && <p className="text-xs text-error-400">{t('landing.autoLoginFailed')}</p>}
    </motion.div>
  );
}

function SuccessState({
  subscriptionUrl,
  cryptoLink,
  contactValue,
  recipientContactValue,
  tariffName,
  periodDays,
  isGift,
  giftMessage,
  recipientInBot,
  botLink,
  contactType,
}: {
  subscriptionUrl: string | null;
  cryptoLink: string | null;
  contactValue: string | null;
  recipientContactValue: string | null;
  tariffName: string | null;
  periodDays: number | null;
  isGift: boolean;
  giftMessage: string | null;
  recipientInBot: boolean | null;
  botLink: string | null;
  contactType: string | null;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    const url = subscriptionUrl ?? cryptoLink;
    if (!url) return;

    try {
      await copyToClipboard(url);
      setCopied(true);
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard write failed silently
    }
  }, [subscriptionUrl, cryptoLink]);

  const displayUrl = subscriptionUrl ?? cryptoLink;
  const displayContact = isGift ? recipientContactValue : contactValue;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-6 text-center"
    >
      <AnimatedCheckmark />

      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-dark-50">
          {isGift ? t('landing.giftSentSuccess') : t('landing.purchaseSuccess')}
        </h1>
        {tariffName && periodDays !== null && (
          <p className="mt-1 text-sm text-dark-300">
            {tariffName} — {periodDays} {t('landing.daysAccess')}
          </p>
        )}
        {isGift && contactType === 'telegram' && recipientInBot === true && (
          <p className="mt-2 text-sm text-dark-400">{t('landing.giftTelegramSent')}</p>
        )}
        {isGift && contactType === 'telegram' && recipientInBot !== true && (
          <p className="mt-2 text-sm text-dark-400">{t('landing.giftTelegramNotInBot')}</p>
        )}
        {!(isGift && contactType === 'telegram') && displayContact && (
          <p className="mt-2 text-sm text-dark-400">
            {isGift
              ? t('landing.giftSentTo', { contact: displayContact })
              : t('landing.keySentTo', { contact: displayContact })}
          </p>
        )}
        {isGift && giftMessage && (
          <p className="mt-2 text-sm italic text-dark-400">
            {t('landing.giftMessage')}: {giftMessage}
          </p>
        )}
      </div>

      {/* Bot link for telegram gifts where recipient is not in bot */}
      {isGift && contactType === 'telegram' && recipientInBot !== true && botLink && (
        <a
          href={botLink}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 px-6 py-3 text-sm font-medium text-on-accent transition-colors hover:bg-accent-400"
        >
          {t('landing.openBot')}
        </a>
      )}

      {/* QR Code */}
      {displayUrl && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white p-5">
            <QRCodeSVG
              value={displayUrl}
              size={200}
              level="M"
              includeMargin={false}
              className="h-[200px] w-[200px]"
            />
          </div>

          {/* Copy button */}
          <button
            type="button"
            onClick={handleCopy}
            className={cn(
              'flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition-all duration-200',
              copied
                ? 'bg-success-500/10 text-success-500'
                : 'bg-dark-800/50 text-dark-200 hover:bg-dark-700/50',
            )}
          >
            {copied ? (
              <>
                <CheckIcon className="h-4 w-4" />
                {t('landing.copied', 'Copied!')}
              </>
            ) : (
              <>
                <ClipboardIcon className="h-4 w-4" />
                {t('landing.copyLink', 'Copy link')}
              </>
            )}
          </button>
        </div>
      )}
    </motion.div>
  );
}

function PendingActivationState({
  tariffName,
  periodDays,
  giftMessage,
  isGift,
  isActivating,
  onActivate,
  autoLoginToken,
}: {
  tariffName: string | null;
  periodDays: number | null;
  giftMessage: string | null;
  isGift: boolean;
  isActivating: boolean;
  onActivate: () => void;
  autoLoginToken: string | null;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const autoLogin = useAutoLogin();
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const handleGoToCabinet = useCallback(async () => {
    if (!autoLoginToken) {
      navigate('/login');
      return;
    }
    setIsLoggingIn(true);
    const outcome = await autoLogin(autoLoginToken);
    if (outcome !== 'signed-in') setIsLoggingIn(false);
    navigate(outcome === 'signed-in' ? '/' : '/login');
  }, [autoLoginToken, autoLogin, navigate]);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-6 text-center"
    >
      {/* Warning icon */}
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-warning-500/10">
        <ExclamationIcon className="h-10 w-10 text-warning-400" />
      </div>

      <div>
        <h1 className="text-xl font-bold text-dark-50">{t('landing.pendingActivation')}</h1>
        {tariffName && periodDays !== null && (
          <p className="mt-1 text-sm text-dark-300">
            {tariffName} — {periodDays} {t('landing.daysAccess')}
          </p>
        )}
        <p className="mt-2 text-sm text-dark-400">{t('landing.pendingActivationDesc')}</p>
        {isGift && giftMessage && (
          <p className="mt-2 text-sm italic text-dark-400">
            {t('landing.giftMessage')}: {giftMessage}
          </p>
        )}
      </div>

      <div className="flex w-full flex-col gap-3">
        <button
          type="button"
          onClick={onActivate}
          disabled={isActivating}
          className={cn(
            'flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-medium text-white transition-colors',
            isActivating
              ? 'cursor-not-allowed bg-accent-500/50'
              : 'bg-accent-500 hover:bg-accent-400',
          )}
        >
          {isActivating ? (
            <>
              <Spinner className="h-4 w-4" />
              {t('landing.activating')}
            </>
          ) : (
            t('landing.activateNow')
          )}
        </button>

        {autoLoginToken && (
          <button
            type="button"
            onClick={handleGoToCabinet}
            disabled={isLoggingIn}
            className={cn(
              'flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-medium transition-colors',
              isLoggingIn
                ? 'cursor-not-allowed bg-dark-800/30 text-dark-400'
                : 'bg-dark-800/50 text-dark-200 hover:bg-dark-700/50',
            )}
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
        )}
      </div>
    </motion.div>
  );
}

function GiftPendingActivationState({
  tariffName,
  periodDays,
  recipientContactValue,
  giftMessage,
  recipientInBot,
  botLink,
  contactType,
}: {
  tariffName: string | null;
  periodDays: number | null;
  recipientContactValue: string | null;
  giftMessage: string | null;
  recipientInBot: boolean | null;
  botLink: string | null;
  contactType: string | null;
}) {
  const { t } = useTranslation();

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-6 text-center"
    >
      <AnimatedCheckmark />

      <div>
        <h1 className="text-xl font-bold text-dark-50">{t('landing.giftSentSuccess')}</h1>
        {tariffName && periodDays !== null && (
          <p className="mt-1 text-sm text-dark-300">
            {tariffName} — {periodDays} {t('landing.daysAccess')}
          </p>
        )}
        {contactType === 'telegram' && recipientInBot === true && (
          <p className="mt-2 text-sm text-dark-400">{t('landing.giftTelegramPendingSent')}</p>
        )}
        {contactType === 'telegram' && recipientInBot !== true && (
          <p className="mt-2 text-sm text-dark-400">{t('landing.giftTelegramPendingNotInBot')}</p>
        )}
        {contactType !== 'telegram' && (
          <p className="mt-2 text-sm text-dark-400">{t('landing.giftPendingActivationDesc')}</p>
        )}
        {contactType !== 'telegram' && recipientContactValue && (
          <p className="mt-2 text-sm text-dark-400">
            {t('landing.giftSentTo', { contact: recipientContactValue })}
          </p>
        )}
        {giftMessage && (
          <p className="mt-2 text-sm italic text-dark-400">
            {t('landing.giftMessage')}: {giftMessage}
          </p>
        )}
      </div>

      {/* Bot link for telegram gifts where recipient is not in bot */}
      {contactType === 'telegram' && recipientInBot !== true && botLink && (
        <a
          href={botLink}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 px-6 py-3 text-sm font-medium text-on-accent transition-colors hover:bg-accent-400"
        >
          {t('landing.openBot')}
        </a>
      )}
    </motion.div>
  );
}

function FailedState({ refunded = false }: { refunded?: boolean }) {
  const { t } = useTranslation();

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-6 text-center"
    >
      <AnimatedCrossmark />
      <div>
        <h1 className="text-xl font-bold text-dark-50">
          {t(refunded ? 'landing.purchaseRefunded' : 'landing.purchaseFailed')}
        </h1>
        <p className="mt-2 text-sm text-dark-400">
          {t(refunded ? 'apiErrors.purchaseRefunded' : 'landing.purchaseFailedDesc')}
        </p>
      </div>
    </motion.div>
  );
}

function PollTimedOutState({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-6 text-center"
    >
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-dark-800/50">
        <ClockIcon className="h-10 w-10 text-dark-400" />
      </div>
      <div>
        <h1 className="text-xl font-bold text-dark-50">
          {t('landing.pollTimedOut', 'Taking longer than expected')}
        </h1>
        <p className="mt-2 text-sm text-dark-400">
          {t(
            'landing.pollTimedOutDesc',
            'Payment processing is taking longer than usual. You can try checking again.',
          )}
        </p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-xl bg-accent-500 px-6 py-3 text-sm font-medium text-on-accent transition-colors hover:bg-accent-400"
      >
        {t('common.retry', 'Retry')}
      </button>
    </motion.div>
  );
}

function GiftLinkShareState({
  claimUrl,
  botClaimLink,
  tariffName,
  periodDays,
  recipientContactValue,
  contactType,
}: {
  claimUrl: string | null;
  botClaimLink: string | null;
  tariffName: string | null;
  periodDays: number | null;
  recipientContactValue: string | null;
  contactType: 'email' | 'telegram' | null;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const message = [
    t('landing.giftLink.shareText', 'I have a gift for you! Activate it here:'),
    '',
    claimUrl,
    botClaimLink ? `${t('landing.giftLink.viaTelegram', 'Telegram:')} ${botClaimLink}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopy = async () => {
    try {
      await copyToClipboard(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-5 text-center"
    >
      <AnimatedCheckmark />
      <div>
        <h1 className="text-xl font-bold text-dark-50">
          {t('landing.giftLink.title', 'Gift is ready!')}
        </h1>
        {tariffName && periodDays !== null && (
          <p className="mt-1 text-sm text-dark-300">
            {tariffName} — {periodDays} {t('landing.daysAccess')}
          </p>
        )}
      </div>

      <p className="text-sm text-dark-300">
        {t(
          'landing.giftLink.subtitle',
          'Send this link to whoever you want to receive the gift — they activate it themselves.',
        )}
      </p>

      {claimUrl && (
        <CopyableField label={t('landing.giftLink.linkLabel', 'Gift link')} value={claimUrl} />
      )}
      {botClaimLink && (
        <CopyableField
          label={t('landing.giftLink.telegramLabel', 'Telegram link')}
          value={botClaimLink}
        />
      )}

      {recipientContactValue && contactType === 'email' && (
        <p className="text-xs text-dark-500">
          {t('landing.giftLink.alsoSent', {
            contact: recipientContactValue,
            defaultValue: 'We also emailed it to {{contact}}.',
          })}
        </p>
      )}

      <button
        type="button"
        onClick={handleCopy}
        className={cn(
          'flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-bold transition-all duration-200 active:scale-[0.98]',
          copied
            ? 'bg-success-500/20 text-success-400'
            : 'bg-accent-500 text-on-accent shadow-lg shadow-accent-500/25 hover:bg-accent-400',
        )}
      >
        {copied ? (
          <>
            <CheckIcon className="h-4 w-4" />
            {t('landing.copied', 'Copied!')}
          </>
        ) : (
          <>
            <ClipboardIcon className="h-4 w-4" />
            {t('landing.giftLink.copyMessage', 'Copy message')}
          </>
        )}
      </button>
    </motion.div>
  );
}

/**
 * The purchase is credited to an account that existed before it: this page has no
 * link, password or sign-in for it. The owner signs in; a purchase waiting for
 * activation is activated from that session.
 */
function AccountLoginRequiredState({
  token,
  status,
  tariffName,
  periodDays,
  botLink,
  onActivated,
}: {
  token: string;
  status: PurchaseStatus['status'];
  tariffName: string | null;
  periodDays: number | null;
  botLink: string | null;
  onActivated: (result: PurchaseStatus) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { activate, busy, error, choice } = useOwnerPurchaseActivation(onActivated);
  const isPending = status === 'pending_activation';

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-6 text-center"
    >
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-accent-500/10">
        <ClockIcon className="h-10 w-10 text-accent-400" />
      </div>

      <div>
        <h1 className="text-xl font-bold text-dark-50">{t('landing.accountLoginRequiredTitle')}</h1>
        {tariffName && periodDays !== null && (
          <p className="mt-1 text-sm text-dark-300">
            {tariffName} — {periodDays} {t('landing.daysAccess')}
          </p>
        )}
        <p className="mt-2 text-sm text-dark-400">
          {isPending
            ? t('landing.accountLoginRequiredPendingText')
            : t('landing.accountLoginRequiredText')}
        </p>
      </div>

      {choice ? (
        <TariffChoicePrompt
          subscriptions={choice}
          busy={busy}
          onAnswer={(answer) => activate(token, answer)}
        />
      ) : (
        <div className="flex w-full flex-col gap-3">
          {!isAuthenticated ? (
            <button
              type="button"
              className="btn-primary w-full"
              onClick={() => navigate('/login', { state: { from: `/buy/success/${token}` } })}
            >
              {t('landing.signIn')}
            </button>
          ) : isPending ? (
            <button
              type="button"
              className="btn-primary flex w-full items-center justify-center gap-2"
              disabled={busy}
              onClick={() => activate(token)}
            >
              {busy && <Spinner className="h-4 w-4" />}
              {t('landing.signInToActivate')}
            </button>
          ) : (
            <button type="button" className="btn-primary w-full" onClick={() => navigate('/')}>
              {t('landing.goToCabinet')}
            </button>
          )}
          {/* The bot shows the subscription but cannot activate a waiting purchase. */}
          {!isAuthenticated && !isPending && botLink && (
            <a
              href={botLink}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary w-full text-center"
            >
              {t('landing.openBot')}
            </a>
          )}
        </div>
      )}
      {error && <p className="text-sm text-error-400">{error}</p>}
    </motion.div>
  );
}

/** Purchase on a separate account without email or password: only the auto-login opens it. */
function SeparateAccountSignIn({ autoLoginToken }: { autoLoginToken: string | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const autoLogin = useAutoLogin();
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState(false);

  const handleGoToCabinet = useCallback(async () => {
    if (!autoLoginToken) {
      navigate('/login');
      return;
    }
    setIsLoggingIn(true);
    setLoginError(false);
    const outcome = await autoLogin(autoLoginToken);
    if (outcome === 'signed-in') {
      navigate('/');
    } else if (outcome === 'expired') {
      navigate('/login');
    } else {
      setLoginError(true);
      setIsLoggingIn(false);
    }
  }, [autoLoginToken, autoLogin, navigate]);

  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <p className="text-sm text-dark-400">{t('landing.separateAccountText')}</p>
      <button
        type="button"
        onClick={handleGoToCabinet}
        disabled={isLoggingIn}
        className="btn-primary flex w-full items-center justify-center gap-2"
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
      {loginError && <p className="text-xs text-error-400">{t('landing.autoLoginFailed')}</p>}
    </div>
  );
}

export default function PurchaseSuccess() {
  const { t } = useTranslation();
  const { token } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const isActivateHint = searchParams.get('activate') === '1';
  const pollStart = useRef(Date.now());
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);
  // Owner activation answers with the link; public status polls never carry it.
  const [ownerResult, setOwnerResult] = useState<PurchaseStatus | null>(null);
  // Мультитариф: купленный тариф у аккаунта уже есть — куда активировать.
  // Страница публичная: подписки аккаунта не показываются, только сам вопрос.
  const [tariffChoice, setTariffChoice] = useState(false);
  const activatingRef = useRef(false);

  // Referrer-Policy: prevent leaking payment token via referer header
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'referrer';
    meta.content = 'no-referrer';
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  const queryClient = useQueryClient();

  const {
    data: polledStatus,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['purchase-status', token],
    queryFn: () => landingApi.getPurchaseStatus(token!),
    enabled: !!token && !pollTimedOut,
    refetchInterval: (query) => {
      const data = query.state.data;
      const currentStatus = data?.status;
      // A gift that reached PAID is terminal for the BUYER (it stays PAID until
      // the recipient claims) — stop polling and show the share link instead of
      // spinning. A paid gift is always claimable, so don't gate on is_claimable.
      if (currentStatus === 'paid' && data?.is_gift) return false;
      if (currentStatus === 'pending' || currentStatus === 'paid') {
        if (Date.now() - pollStart.current > MAX_POLL_MS) {
          setPollTimedOut(true);
          return false;
        }
        return 3_000;
      }
      return false;
    },
    retry: 2,
  });

  const purchaseStatus = ownerResult ?? polledStatus;

  const handleRetryPoll = useCallback(() => {
    pollStart.current = Date.now();
    setPollTimedOut(false);
    refetch();
  }, [refetch]);

  const handleActivate = useCallback(
    async (answer?: PublicTariffChoiceAnswer) => {
      if (!token || activatingRef.current) return;
      activatingRef.current = true;
      setIsActivating(true);
      setActivationError(null);
      try {
        const result = await landingApi.activatePurchase(token, answer);
        setTariffChoice(false);
        queryClient.setQueryData(['purchase-status', token], result);
      } catch (err) {
        if (tariffChoiceFromError(err) !== null) {
          setTariffChoice(true);
          return;
        }
        setTariffChoice(false);
        setActivationError(getLocalizedApiErrorMessage(err, t('landing.activationFailed'), t));
        // Credited to an existing account: reload the status to show the sign-in screen.
        // Refunded in full: the purchase is closed, the activate button must go.
        const code = getApiErrorCode(err);
        if (code === 'account_login_required' || code === 'purchase_refunded') void refetch();
      } finally {
        activatingRef.current = false;
        setIsActivating(false);
      }
    },
    [token, queryClient, refetch, t],
  );

  // Handed out once and cleared on the server: later polls carry null.
  const autoLoginToken = useRetainedAutoLoginToken(purchaseStatus?.auto_login_token);

  const isSuccess = purchaseStatus?.status === 'delivered';

  // Fire analytics goal on successful delivery (once per purchase).
  // Idempotency keyed by token so a page refresh doesn't double-count.
  useEffect(() => {
    if (!isSuccess || !token) return;
    const FIRED_KEY = `ym_buy_success_${token}`;
    try {
      if (localStorage.getItem(FIRED_KEY)) return;
    } catch {
      /* ignore */
    }
    try {
      const counterId = localStorage.getItem('ym_counter_id');
      const w = window as unknown as Record<string, unknown>;
      if (counterId && typeof w.ym === 'function') {
        (w.ym as (...args: unknown[]) => void)(Number(counterId), 'reachGoal', 'buy_success');
        try {
          localStorage.setItem(FIRED_KEY, '1');
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* analytics error */
    }
  }, [isSuccess, token]);

  const isPendingActivation = purchaseStatus?.status === 'pending_activation';
  const isFailed = purchaseStatus?.status === 'failed' || purchaseStatus?.status === 'expired';

  // Deferred gift the buyer just paid for → show the transferable claim link to
  // forward (it stays PAID until the recipient claims it).
  const isBuyerGiftLink = purchaseStatus?.status === 'paid' && !!purchaseStatus?.is_gift;

  // Gift pending activation → buyer sees "gift sent" message, not the activate button.
  // Recipient arrives via email link with ?activate=1 and sees the activate button instead.
  const isGiftPendingActivation = isPendingActivation && purchaseStatus?.is_gift && !isActivateHint;

  // Credited to an account that existed before the purchase: only its owner opens it.
  const isAccountLoginRequired =
    !!purchaseStatus?.account_login_required &&
    !purchaseStatus.is_gift &&
    (isSuccess || isPendingActivation);
  const isSeparateAccount = isSuccess && !!purchaseStatus?.separate_account;

  // Email self-purchase delivered → show cabinet credentials
  const isEmailSelfPurchase =
    isSuccess &&
    purchaseStatus.contact_type === 'email' &&
    !purchaseStatus.is_gift &&
    purchaseStatus.cabinet_email;

  return (
    // py-10 — карточка выше экрана не липнет к его краям (как у подарка и купона).
    // anywhere — почта получателя в центрованной колонке переносится, а не
    // растягивает колонку шире карточки (наследуется всеми состояниями).
    <div className="flex min-h-dvh items-center justify-center bg-dark-950 px-4 py-10">
      <div
        className="w-full max-w-md rounded-2xl border border-dark-800/50 bg-dark-900/50 p-8 [overflow-wrap:anywhere]"
        aria-live="polite"
        aria-atomic="true"
      >
        {isError && !ownerResult ? (
          <FailedState />
        ) : isAccountLoginRequired && token ? (
          <AccountLoginRequiredState
            token={token}
            status={purchaseStatus.status}
            tariffName={purchaseStatus.tariff_name}
            periodDays={purchaseStatus.period_days}
            botLink={purchaseStatus.bot_link}
            onActivated={setOwnerResult}
          />
        ) : isBuyerGiftLink ? (
          <GiftLinkShareState
            claimUrl={purchaseStatus.claim_url}
            botClaimLink={purchaseStatus.bot_claim_link}
            tariffName={purchaseStatus.tariff_name}
            periodDays={purchaseStatus.period_days}
            recipientContactValue={purchaseStatus.recipient_contact_value}
            contactType={purchaseStatus.contact_type}
          />
        ) : isEmailSelfPurchase ? (
          <CabinetCredentialsState
            cabinetEmail={purchaseStatus.cabinet_email!}
            cabinetPassword={purchaseStatus.cabinet_password}
            autoLoginToken={autoLoginToken}
            tariffName={purchaseStatus.tariff_name}
            periodDays={purchaseStatus.period_days}
          />
        ) : isSuccess ? (
          <div className="space-y-6">
            <SuccessState
              subscriptionUrl={purchaseStatus.subscription_url}
              cryptoLink={purchaseStatus.subscription_crypto_link}
              contactValue={purchaseStatus.contact_value}
              recipientContactValue={purchaseStatus.recipient_contact_value}
              tariffName={purchaseStatus.tariff_name}
              periodDays={purchaseStatus.period_days}
              isGift={purchaseStatus.is_gift}
              giftMessage={purchaseStatus.gift_message}
              recipientInBot={purchaseStatus.recipient_in_bot}
              botLink={purchaseStatus.bot_link}
              contactType={purchaseStatus.contact_type}
            />
            {isSeparateAccount && <SeparateAccountSignIn autoLoginToken={autoLoginToken} />}
          </div>
        ) : isGiftPendingActivation ? (
          <GiftPendingActivationState
            tariffName={purchaseStatus.tariff_name}
            periodDays={purchaseStatus.period_days}
            recipientContactValue={purchaseStatus.recipient_contact_value}
            giftMessage={purchaseStatus.gift_message}
            recipientInBot={purchaseStatus.recipient_in_bot}
            botLink={purchaseStatus.bot_link}
            contactType={purchaseStatus.contact_type}
          />
        ) : isPendingActivation ? (
          <div className="space-y-4">
            <PendingActivationState
              tariffName={purchaseStatus.tariff_name}
              periodDays={purchaseStatus.period_days}
              giftMessage={purchaseStatus.gift_message}
              isGift={purchaseStatus.is_gift}
              isActivating={isActivating}
              onActivate={() => handleActivate()}
              autoLoginToken={autoLoginToken}
            />
            {tariffChoice && (
              <div className="flex justify-center">
                <TariffChoicePrompt
                  busy={isActivating}
                  onAnswer={(answer) => handleActivate(answer)}
                />
              </div>
            )}
            {activationError && (
              <p className="text-center text-sm text-error-400">{activationError}</p>
            )}
          </div>
        ) : isFailed ? (
          <FailedState refunded={purchaseStatus?.refunded} />
        ) : pollTimedOut ? (
          <PollTimedOutState onRetry={handleRetryPoll} />
        ) : (
          <PendingState />
        )}
      </div>
    </div>
  );
}
