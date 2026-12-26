import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { authApi } from '../api/auth';
import { brandingApi, type TelegramWidgetConfig, type EmailAuthEnabled } from '../api/branding';
import { useToast } from '../components/Toast';
import { Card } from '@/components/data-display/Card';
import { Button } from '@/components/primitives/Button';
import { staggerContainer, staggerItem } from '@/components/motion/transitions';
import ProviderIcon from '../components/ProviderIcon';
import { ExternalLinkConfirm } from '../components/ExternalLinkConfirm';
import { getErrorDetail, saveLinkOAuthState } from '../utils/oauth';
import { getApiErrorMessage } from '../utils/api-error';
import { getTelegramInitData } from '../hooks/useTelegramSDK';
import { usePlatform, useIsTelegram } from '@/platform/hooks/usePlatform';
import { applyReissuedSession, useAuthStore } from '../store/auth';
import { isValidEmail } from '../utils/validation';
import type { LinkedProvider } from '../types';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';

const OAUTH_PROVIDERS = ['google', 'yandex', 'discord', 'vk'];

const isOAuthProvider = (provider: string): boolean => OAUTH_PROVIDERS.includes(provider);

const isLinkableProvider = (provider: string): boolean =>
  isOAuthProvider(provider) || provider === 'telegram' || provider === 'email';

// SessionStorage key for Telegram link CSRF state
export const LINK_TELEGRAM_STATE_KEY = 'link_telegram_state';

const LINK_SCRIPT_LOAD_TIMEOUT_MS = 8000;

// The server keeps a link finished in the external browser for 10 minutes.
const EXTERNAL_LINK_CONFIRM_MS = 10 * 60 * 1000;

/** Telegram account linking widget (browser only). Supports OIDC popup and legacy widget. */
export function TelegramLinkWidget() {
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [oidcLoading, setOidcLoading] = useState(false);
  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [scriptFailed, setScriptFailed] = useState(false);
  const mountedRef = useRef(true);

  const { data: widgetConfig } = useQuery<TelegramWidgetConfig>({
    queryKey: ['telegram-widget-config'],
    queryFn: brandingApi.getTelegramWidgetConfig,
    staleTime: 60000,
  });

  const botUsername =
    widgetConfig?.bot_username || import.meta.env.VITE_TELEGRAM_BOT_USERNAME || '';
  const isOIDC = Boolean(widgetConfig?.oidc_enabled && widgetConfig?.oidc_client_id);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleLinkResult = useCallback(
    async (response: Awaited<ReturnType<typeof authApi.linkTelegram>>) => {
      if (response.merge_required && response.merge_token) {
        navigate(`/merge/${response.merge_token}`, { replace: true });
      } else {
        queryClient.invalidateQueries({ queryKey: ['linked-providers'] });
        showToast({ type: 'success', message: t('profile.accounts.linkSuccess') });
      }
    },
    [navigate, queryClient, showToast, t],
  );

  // Handle script load failure (timeout or error)
  const handleScriptFailed = useCallback(() => {
    if (!mountedRef.current || scriptLoaded) return;
    setScriptFailed(true);
  }, [scriptLoaded]);

  // OIDC callback handler (ref pattern to avoid stale closures)
  const handleOIDCCallbackRef =
    useRef<(data: { id_token?: string; error?: string }) => void>(undefined);

  handleOIDCCallbackRef.current = async (data: { id_token?: string; error?: string }) => {
    if (!mountedRef.current) return;
    if (data.error || !data.id_token) {
      setOidcLoading(false);
      showToast({
        type: 'error',
        message: data.error || t('profile.accounts.linkError'),
      });
      return;
    }
    try {
      setOidcLoading(true);
      const response = await authApi.linkTelegram({ id_token: data.id_token });
      if (mountedRef.current) await handleLinkResult(response);
    } catch (err: unknown) {
      if (mountedRef.current) {
        showToast({
          type: 'error',
          message: getLocalizedApiErrorMessage(
            err,
            getErrorDetail(err) || t('profile.accounts.linkError'),
            t,
          ),
        });
      }
    } finally {
      if (mountedRef.current) setOidcLoading(false);
    }
  };

  // Load OIDC script and init with timeout
  useEffect(() => {
    if (!isOIDC || !widgetConfig?.oidc_client_id) return;

    const scriptId = 'telegram-login-oidc-script';
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;

    const initTelegramLogin = () => {
      if (window.Telegram?.Login) {
        window.Telegram.Login.init(
          {
            client_id: Number(widgetConfig.oidc_client_id) || widgetConfig.oidc_client_id,
            request_access: widgetConfig.request_access ? ['write'] : undefined,
            lang: document.documentElement.lang || 'en',
          },
          (data) => handleOIDCCallbackRef.current?.(data),
        );
        setScriptLoaded(true);
      }
    };

    const timeoutId = setTimeout(() => {
      if (!scriptLoaded) {
        handleScriptFailed();
      }
    }, LINK_SCRIPT_LOAD_TIMEOUT_MS);

    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.src = 'https://oauth.telegram.org/js/telegram-login.js?3';
      script.async = true;
      script.onload = () => {
        clearTimeout(timeoutId);
        initTelegramLogin();
      };
      script.onerror = () => {
        clearTimeout(timeoutId);
        handleScriptFailed();
      };
      document.head.appendChild(script);
    } else {
      clearTimeout(timeoutId);
      initTelegramLogin();
    }

    return () => clearTimeout(timeoutId);
  }, [
    isOIDC,
    widgetConfig?.oidc_client_id,
    widgetConfig?.request_access,
    scriptLoaded,
    handleScriptFailed,
  ]);

  // Ref-based callback for legacy widget (avoids re-creating iframe on every render)
  const handleWidgetAuthRef = useRef<(user: Record<string, unknown>) => void>(undefined);
  handleWidgetAuthRef.current = async (user: Record<string, unknown>) => {
    if (!mountedRef.current) return;
    try {
      const response = await authApi.linkTelegram({
        id: user.id as number,
        first_name: user.first_name as string,
        last_name: (user.last_name as string) || undefined,
        username: (user.username as string) || undefined,
        photo_url: (user.photo_url as string) || undefined,
        auth_date: user.auth_date as number,
        hash: user.hash as string,
      });
      if (mountedRef.current) await handleLinkResult(response);
    } catch (err: unknown) {
      if (mountedRef.current) {
        showToast({
          type: 'error',
          message: getLocalizedApiErrorMessage(
            err,
            getErrorDetail(err) || t('profile.accounts.linkError'),
            t,
          ),
        });
      }
    }
  };

  // Legacy widget effect (only when NOT OIDC) with timeout
  useEffect(() => {
    if (isOIDC || !containerRef.current || !botUsername) return;

    const container = containerRef.current;
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    const callbackName = '__onTelegramLinkAuth';
    (window as unknown as Record<string, unknown>)[callbackName] = (
      user: Record<string, unknown>,
    ) => {
      handleWidgetAuthRef.current?.(user);
    };

    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?23';
    script.setAttribute('data-telegram-login', botUsername);
    script.setAttribute('data-size', 'small');
    script.setAttribute('data-radius', '8');
    script.setAttribute('data-onauth', `${callbackName}(user)`);
    script.setAttribute('data-request-access', 'write');
    script.async = true;

    const timeoutId = setTimeout(() => {
      if (container && !container.querySelector('iframe')) {
        handleScriptFailed();
      }
    }, LINK_SCRIPT_LOAD_TIMEOUT_MS);

    script.onerror = () => {
      clearTimeout(timeoutId);
      handleScriptFailed();
    };

    container.appendChild(script);

    return () => {
      clearTimeout(timeoutId);
      delete (window as unknown as Record<string, unknown>)[callbackName];
      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }
    };
  }, [isOIDC, botUsername, handleScriptFailed]);

  if (!botUsername && !isOIDC) {
    return null;
  }

  // Script failed to load - show unavailable message with bot link
  if (scriptFailed) {
    // Свой key: без него React отдавал подсказке тот же <div>, что был
    // контейнером виджета, а уборка виджета вручную чистит этот контейнер —
    // подсказка и ссылка на бота появлялись и тут же пропадали, карточка
    // оставалась пустой (в РФ без VPN telegram.org часто не грузится).
    return (
      <div key="telegram-fallback" className="flex max-w-[200px] flex-col items-center gap-1.5">
        <p className="break-words text-center text-xs text-dark-400">
          {t('profile.accounts.telegramLinkUnavailable')}
        </p>
        <a
          href={`https://t.me/${botUsername}`}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all text-sm text-accent-400 transition-colors hover:text-accent-300"
        >
          @{botUsername}
        </a>
      </div>
    );
  }

  if (isOIDC) {
    return (
      <Button
        variant="secondary"
        size="sm"
        disabled={oidcLoading || !scriptLoaded}
        loading={oidcLoading}
        onClick={() => {
          setOidcLoading(true);
          if (window.Telegram?.Login) {
            window.Telegram.Login.open();
          } else {
            setOidcLoading(false);
          }
        }}
      >
        {t('profile.accounts.link')}
      </Button>
    );
  }

  return <div key="telegram-widget" ref={containerRef} className="flex items-center" />;
}

function LoadingSkeleton() {
  return (
    <SkeletonGroup className="space-y-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Skeleton circle className="h-6 w-6 shrink-0" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-32" />
              </div>
            </div>
            <Skeleton className="h-8 w-20 shrink-0" />
          </div>
        </Card>
      ))}
    </SkeletonGroup>
  );
}

export default function ConnectedAccounts() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [confirmingUnlink, setConfirmingUnlink] = useState<string | null>(null);
  const [linkingProvider, setLinkingProvider] = useState<string | null>(null);
  const [waitingExternalLink, setWaitingExternalLink] = useState(false);
  // `state` of the link started in the external browser: the code confirms this link.
  const [externalLinkState, setExternalLinkState] = useState<string | null>(null);
  const blurTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Email linking inline form state
  const [emailFormOpen, setEmailFormOpen] = useState(false);
  const [emailValue, setEmailValue] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailConfirmPassword, setEmailConfirmPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailSuccess, setEmailSuccess] = useState<string | null>(null);
  // Email-merge confirmation: the target email belongs to another account, so a
  // one-time code was mailed to it; verifying the code yields the merge token.
  const [emailMergeCodePending, setEmailMergeCodePending] = useState(false);
  const [emailMergeCode, setEmailMergeCode] = useState('');
  const setUser = useAuthStore((state) => state.setUser);

  const { data: emailAuthConfig } = useQuery<EmailAuthEnabled>({
    queryKey: ['email-auth-enabled'],
    queryFn: brandingApi.getEmailAuthEnabled,
    staleTime: 60000,
  });
  const isEmailAuthEnabled = emailAuthConfig?.enabled ?? true;

  const inTelegram = useIsTelegram();
  const platform = usePlatform();

  useEffect(() => {
    return () => {
      if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
    };
  }, []);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['linked-providers'],
    queryFn: () => authApi.getLinkedProviders(),
    refetchOnWindowFocus: true,
  });

  const stopExternalLink = useCallback(() => {
    setWaitingExternalLink(false);
    setExternalLinkState(null);
  }, []);

  // The external browser only shows a code; the link waits for it as long as the
  // server keeps the pending result (10 minutes).
  useEffect(() => {
    if (!waitingExternalLink) return;
    const timeout = setTimeout(() => {
      stopExternalLink();
      showToast({ type: 'warning', message: t('profile.accounts.pollingTimeout') });
    }, EXTERNAL_LINK_CONFIRM_MS);
    return () => clearTimeout(timeout);
  }, [waitingExternalLink, stopExternalLink, showToast, t]);

  const unlinkMutation = useMutation({
    mutationFn: async (provider: string) => {
      const response = await authApi.unlinkProvider(provider);
      // Unlinking ends every session; continue with the one issued for this client.
      applyReissuedSession(response.session);
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['linked-providers'] });
      showToast({
        type: 'success',
        message: t('profile.accounts.unlinkSuccess'),
      });
    },
    onError: () => {
      showToast({
        type: 'error',
        message: t('profile.accounts.unlinkError'),
      });
    },
    onSettled: () => {
      setConfirmingUnlink(null);
    },
  });

  const registerEmailMutation = useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      authApi.registerEmail(email, password),
    onSuccess: async (response) => {
      if (response.merge_required && response.merge_token) {
        navigate(`/merge/${response.merge_token}`, { replace: true });
        return;
      }
      // The email belongs to another account: a one-time code was mailed to it.
      // Switch to the code step; verifying it yields the merge token.
      if (response.merge_required && response.merge_verification === 'email_code') {
        setEmailMergeCodePending(true);
        setEmailMergeCode('');
        setEmailSuccess(t('profile.emailMergeCodeSent'));
        setEmailError(null);
        return;
      }
      setEmailSuccess(t('profile.emailSent'));
      setEmailError(null);
      setEmailValue('');
      setEmailPassword('');
      setEmailConfirmPassword('');
      const updatedUser = await authApi.getMe();
      setUser(updatedUser);
      queryClient.invalidateQueries({ queryKey: ['linked-providers'] });
      // Note: auth user lives in the zustand store, not in React Query —
      // the explicit setUser above IS the refresh. No ['user'] query exists.
    },
    onError: (err: unknown) => {
      const detail = getApiErrorMessage(err, '');
      // The email belongs to another account and merging it requires proving
      // ownership: the backend asks for THAT account's password (account-takeover
      // fix). Guide the user to enter it rather than showing a dead-end error.
      if (detail.includes('merge')) {
        setEmailError(t('profile.emailMergePasswordRequired'));
      } else if (detail.includes('already registered')) {
        setEmailError(t('profile.emailAlreadyRegistered'));
      } else if (detail.includes('already have a verified email')) {
        setEmailError(t('profile.alreadyHaveEmail'));
      } else {
        setEmailError(getLocalizedApiErrorMessage(err, t('common.error'), t));
      }
      setEmailSuccess(null);
    },
  });

  const verifyEmailMergeMutation = useMutation({
    mutationFn: (code: string) => authApi.verifyEmailMerge(code),
    onSuccess: (response) => {
      if (response.merge_token) {
        navigate(`/merge/${response.merge_token}`, { replace: true });
      }
    },
    onError: (err: unknown) => {
      setEmailError(getLocalizedApiErrorMessage(err, t('profile.emailMergeCodeInvalid'), t));
    },
  });

  const handleVerifyMergeCode = (e: React.SyntheticEvent) => {
    e.preventDefault();
    setEmailError(null);
    const code = emailMergeCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setEmailError(t('profile.emailMergeCodeInvalid'));
      return;
    }
    verifyEmailMergeMutation.mutate(code);
  };

  const cancelEmailMerge = () => {
    setEmailMergeCodePending(false);
    setEmailMergeCode('');
    setEmailError(null);
    setEmailSuccess(null);
  };

  const handleEmailSubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    setEmailError(null);
    setEmailSuccess(null);

    if (!emailValue.trim() || !isValidEmail(emailValue.trim())) {
      setEmailError(t('profile.invalidEmail'));
      return;
    }
    if (!emailPassword || emailPassword.length < 8) {
      setEmailError(t('profile.passwordMinLength'));
      return;
    }
    if (emailPassword !== emailConfirmPassword) {
      setEmailError(t('profile.passwordsMismatch'));
      return;
    }
    registerEmailMutation.mutate({ email: emailValue, password: emailPassword });
  };

  const canUnlink = (provider: LinkedProvider): boolean => {
    if (!provider.linked) return false;
    if (!isOAuthProvider(provider.provider)) return false;
    const linkedCount = data?.providers.filter((p) => p.linked).length ?? 0;
    return linkedCount > 1;
  };

  const handleLinkOAuth = async (provider: string) => {
    if (linkingProvider) return;
    setLinkingProvider(provider);
    try {
      const { authorize_url, state } = await authApi.linkProviderInit(provider);
      if (!authorize_url || !state) {
        throw new Error('Invalid response from server');
      }

      // Validate redirect URL — only allow HTTPS to prevent open redirect
      let parsed: URL;
      try {
        parsed = new URL(authorize_url);
      } catch {
        throw new Error('Invalid OAuth redirect URL');
      }
      if (parsed.protocol !== 'https:') {
        throw new Error('Invalid OAuth redirect URL');
      }

      if (inTelegram) {
        // Mini App: open in external browser to avoid WebView OAuth restrictions.
        // The callback uses the server-complete flow (state token, no JWT) and shows a code.
        platform.openLink(authorize_url);
        setLinkingProvider(null);
        // The browser shows a code; the link is finished here with it.
        setExternalLinkState(state);
        setWaitingExternalLink(true);
        showToast({
          type: 'info',
          message: t('profile.accounts.continueInBrowser'),
        });
      } else {
        // Regular browser: navigate within the same tab.
        // Save state in sessionStorage for the callback page to verify.
        if (!saveLinkOAuthState(state, provider)) {
          throw new Error('OAuth state is not persistable');
        }
        window.location.href = authorize_url;
      }
    } catch (err: unknown) {
      showToast({
        type: 'error',
        message: getLocalizedApiErrorMessage(
          err,
          getErrorDetail(err) || t('profile.accounts.linkError'),
          t,
        ),
      });
      setLinkingProvider(null);
    }
  };

  const handleLinkTelegram = async () => {
    if (linkingProvider) return;
    const initData = getTelegramInitData();
    if (!initData) return;

    setLinkingProvider('telegram');
    try {
      const response = await authApi.linkTelegram({ init_data: initData });
      if (response.merge_required && response.merge_token) {
        navigate(`/merge/${response.merge_token}`, { replace: true });
      } else {
        queryClient.invalidateQueries({ queryKey: ['linked-providers'] });
        showToast({ type: 'success', message: t('profile.accounts.linkSuccess') });
      }
    } catch (err: unknown) {
      showToast({
        type: 'error',
        message: getLocalizedApiErrorMessage(
          err,
          getErrorDetail(err) || t('profile.accounts.linkError'),
          t,
        ),
      });
    } finally {
      setLinkingProvider(null);
    }
  };

  const handleLink = async (provider: string) => {
    if (provider === 'telegram') {
      await handleLinkTelegram();
    } else {
      await handleLinkOAuth(provider);
    }
  };

  const handleUnlink = (provider: string) => {
    if (confirmingUnlink === provider) {
      setConfirmingUnlink(null);
      unlinkMutation.mutate(provider);
    } else {
      setConfirmingUnlink(provider);
    }
  };

  const renderLinkButton = (provider: LinkedProvider) => {
    if (provider.provider === 'email') {
      if (!isEmailAuthEnabled) return null;
      return (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setEmailFormOpen((prev) => !prev);
            setEmailError(null);
            setEmailSuccess(null);
          }}
        >
          {emailFormOpen ? t('common.cancel') : t('profile.accounts.link')}
        </Button>
      );
    }

    if (provider.provider === 'telegram') {
      if (inTelegram && getTelegramInitData()) {
        // Mini App: one-click button
        return (
          <Button
            variant="secondary"
            size="sm"
            disabled={linkingProvider !== null || waitingExternalLink}
            loading={linkingProvider === 'telegram'}
            onClick={() => handleLink('telegram')}
          >
            {t('profile.accounts.link')}
          </Button>
        );
      }
      // Browser: Telegram Login Widget
      return <TelegramLinkWidget />;
    }

    if (isOAuthProvider(provider.provider)) {
      return (
        <Button
          variant="secondary"
          size="sm"
          disabled={linkingProvider !== null || waitingExternalLink}
          loading={linkingProvider === provider.provider}
          onClick={() => handleLink(provider.provider)}
        >
          {t('profile.accounts.link')}
        </Button>
      );
    }

    return null;
  };

  return (
    // key: remount the container when loading resolves — stagger orchestration
    // runs once on mount, so provider cards arriving from the API later would
    // otherwise stay stuck at their initial variant (opacity 0) after a hard refresh
    <motion.div
      key={isLoading ? 'loading' : 'ready'}
      className="space-y-6"
      variants={staggerContainer}
      initial="initial"
      animate="animate"
    >
      {/* Page title */}
      <motion.div variants={staggerItem}>
        <h1 className="text-[22px] font-extrabold tracking-[-0.02em] text-dark-50 sm:text-[28px]">
          {t('profile.accounts.title')}
        </h1>
        <p className="mt-1 text-dark-400">{t('profile.accounts.subtitle')}</p>
      </motion.div>

      {waitingExternalLink && externalLinkState && (
        <motion.div variants={staggerItem}>
          <ExternalLinkConfirm
            linkState={externalLinkState}
            onDone={stopExternalLink}
            onCancel={stopExternalLink}
          />
        </motion.div>
      )}

      {/* Loading state */}
      {isLoading && (
        <motion.div variants={staggerItem}>
          <LoadingSkeleton />
        </motion.div>
      )}

      {/* Error state */}
      {isError && (
        <motion.div variants={staggerItem}>
          <Card>
            <p className="text-center text-dark-400">{t('common.error')}</p>
          </Card>
        </motion.div>
      )}

      {/* Provider cards */}
      {data && data.providers.length > 0 && (
        <motion.div variants={staggerItem} className="bc-tariff-list">
          {data.providers.map((provider) => (
            <div key={provider.provider} className="bc-tariff-row is-static">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <ProviderIcon provider={provider.provider} />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-dark-100">
                      {t(`profile.accounts.providers.${provider.provider}`)}
                    </p>
                    {provider.identifier && (
                      <p className="truncate text-sm text-dark-400">{provider.identifier}</p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  {provider.linked ? (
                    <>
                      <span className="text-sm text-success-500">
                        {t('profile.accounts.linked')}
                      </span>
                      {canUnlink(provider) && (
                        <Button
                          variant={
                            confirmingUnlink === provider.provider ? 'destructive' : 'outline'
                          }
                          size="sm"
                          disabled={unlinkMutation.isPending}
                          loading={
                            unlinkMutation.isPending &&
                            unlinkMutation.variables === provider.provider
                          }
                          onClick={() => handleUnlink(provider.provider)}
                          onBlur={() => {
                            blurTimeoutRef.current = setTimeout(() => {
                              setConfirmingUnlink((cur) =>
                                cur === provider.provider ? null : cur,
                              );
                            }, 150);
                          }}
                        >
                          {confirmingUnlink === provider.provider
                            ? t('profile.accounts.unlinkConfirmBtn')
                            : t('profile.accounts.unlink')}
                        </Button>
                      )}
                    </>
                  ) : (
                    isLinkableProvider(provider.provider) && renderLinkButton(provider)
                  )}
                </div>
              </div>

              {confirmingUnlink === provider.provider && provider.forgets_email && (
                <p className="mt-2 text-xs text-warning-400">
                  {t('profile.accounts.unlinkForgetsEmail', { email: provider.forgets_email })}
                </p>
              )}

              {/* Inline email linking form */}
              {provider.provider === 'email' && !provider.linked && (
                <AnimatePresence>
                  {emailFormOpen && (
                    <motion.div
                      key="email-link-form"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-4 border-t border-dark-700/30 pt-4">
                        <p className="mb-4 text-sm text-dark-400">
                          {emailMergeCodePending
                            ? t('profile.emailMergeCodeDescription')
                            : t('profile.linkEmailDescription')}
                        </p>
                        {emailMergeCodePending ? (
                          <form onSubmit={handleVerifyMergeCode} className="space-y-3">
                            <div>
                              <label htmlFor="email-merge-code" className="label">
                                {t('profile.emailMergeCodeLabel')}
                              </label>
                              <input
                                id="email-merge-code"
                                type="text"
                                inputMode="numeric"
                                maxLength={6}
                                value={emailMergeCode}
                                onChange={(e) =>
                                  setEmailMergeCode(e.target.value.replace(/\D/g, ''))
                                }
                                placeholder="000000"
                                className="input tracking-[0.5em]"
                                autoComplete="one-time-code"
                              />
                            </div>
                            {emailError && (
                              <div className="rounded-xl border border-error-500/30 bg-error-500/10 p-3 text-sm text-error-400">
                                {emailError}
                              </div>
                            )}
                            {emailSuccess && (
                              <div className="rounded-xl border border-success-500/30 bg-success-500/10 p-3 text-sm text-success-400">
                                {emailSuccess}
                              </div>
                            )}
                            <Button
                              type="submit"
                              fullWidth
                              loading={verifyEmailMergeMutation.isPending}
                            >
                              {t('profile.emailMergeConfirm')}
                            </Button>
                            <button
                              type="button"
                              onClick={cancelEmailMerge}
                              className="w-full text-sm text-dark-400 transition-colors hover:text-dark-200"
                            >
                              {t('common.cancel')}
                            </button>
                          </form>
                        ) : (
                          <form onSubmit={handleEmailSubmit} className="space-y-3">
                            <div>
                              <label htmlFor="email-link-input" className="label">
                                {t('auth.email')}
                              </label>
                              <input
                                id="email-link-input"
                                type="email"
                                value={emailValue}
                                onChange={(e) => setEmailValue(e.target.value)}
                                placeholder="email@example.com"
                                className="input"
                                autoComplete="email"
                              />
                            </div>
                            <div>
                              <label htmlFor="email-link-password" className="label">
                                {t('auth.password')}
                              </label>
                              <input
                                id="email-link-password"
                                type="password"
                                value={emailPassword}
                                onChange={(e) => setEmailPassword(e.target.value)}
                                placeholder={t('profile.passwordPlaceholder')}
                                className="input"
                                autoComplete="new-password"
                              />
                              <p className="mt-1 text-xs text-dark-500">
                                {t('profile.passwordHint')}
                              </p>
                            </div>
                            <div>
                              <label htmlFor="email-link-confirm" className="label">
                                {t('auth.confirmPassword')}
                              </label>
                              <input
                                id="email-link-confirm"
                                type="password"
                                value={emailConfirmPassword}
                                onChange={(e) => setEmailConfirmPassword(e.target.value)}
                                placeholder={t('profile.confirmPasswordPlaceholder')}
                                className="input"
                                autoComplete="new-password"
                              />
                            </div>

                            {emailError && (
                              <div className="rounded-xl border border-error-500/30 bg-error-500/10 p-3 text-sm text-error-400">
                                {emailError}
                              </div>
                            )}
                            {emailSuccess && (
                              <div className="rounded-xl border border-success-500/30 bg-success-500/10 p-3 text-sm text-success-400">
                                {emailSuccess}
                              </div>
                            )}

                            <Button
                              type="submit"
                              fullWidth
                              loading={registerEmailMutation.isPending}
                            >
                              {t('profile.linkEmail')}
                            </Button>
                          </form>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>
          ))}
        </motion.div>
      )}
    </motion.div>
  );
}
