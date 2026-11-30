import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../store/auth';
import { useShallow } from 'zustand/shallow';
import { authApi } from '../api/auth';
import { isValidEmail } from '../utils/validation';
import {
  brandingApi,
  getCachedBranding,
  setCachedBranding,
  preloadLogo,
  isLogoPreloaded,
  type BrandingInfo,
  type EmailAuthEnabled,
} from '../api/branding';
import { getAndClearReturnUrl, tokenStorage } from '../utils/token';
import { getApiErrorCode, getApiErrorMessage } from '../utils/api-error';
import { isInTelegramWebApp, getTelegramInitData, useTelegramSDK } from '../hooks/useTelegramSDK';
import { closeMiniApp } from '@telegram-apps/sdk-react';
import LanguageSwitcher from '../components/LanguageSwitcher';
import TelegramLoginButton from '../components/TelegramLoginButton';
import OAuthProviderIcon from '../components/OAuthProviderIcon';
import { saveOAuthState } from '../utils/oauth';
import { getPendingReferralCode } from '../utils/referral';
import { UsersIcon, EmailIcon, RefreshIcon, ChevronDownIcon } from '@/components/icons';
import { CheckEmailCard } from '@/components/auth/CheckEmailCard';
import LegalConsent from '../components/LegalConsent';
import LegalConsentGate from '../components/LegalConsentGate';
import { useLegalConsentGate } from '../hooks/useLegalConsentGate';
import { infoApi } from '../api/info';
import type { LegalConsentConfig } from '../types';
import { safeLocal, safeSession } from '../utils/safeStorage';
import { BrandName } from '../components/BrandName';

export default function Login() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    isAuthenticated,
    isLoading: isAuthInitializing,
    loginWithTelegram,
    loginWithEmail,
    registerWithEmail,
  } = useAuthStore(
    useShallow((state) => ({
      isAuthenticated: state.isAuthenticated,
      isLoading: state.isLoading,
      loginWithTelegram: state.loginWithTelegram,
      loginWithEmail: state.loginWithEmail,
      registerWithEmail: state.registerWithEmail,
    })),
  );

  // Get referral code from localStorage (captured from ?ref= param at module level in auth store)
  const referralCode = getPendingReferralCode() || '';

  const [authMode, setAuthMode] = useState<'login' | 'register'>(() =>
    referralCode ? 'register' : 'login',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isTelegramWebApp, setIsTelegramWebApp] = useState(false);
  const [logoLoaded, setLogoLoaded] = useState(() => isLogoPreloaded());
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState('');
  const [forgotPasswordSent, setForgotPasswordSent] = useState(false);
  const [forgotPasswordLoading, setForgotPasswordLoading] = useState(false);
  const [forgotPasswordError, setForgotPasswordError] = useState('');
  const [showEmailForm, setShowEmailForm] = useState(true);

  // Гейт согласия с офертой/политикой для НОВОГО пользователя. Конфиг публичный:
  // нужен до авторизации, чтобы нарисовать чекбоксы ещё на экране входа.
  const { data: legalConsent } = useQuery<LegalConsentConfig>({
    queryKey: ['legal-consent-config', i18n.language],
    queryFn: () => infoApi.getLegalConsentConfig(i18n.language),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  // Telegram-вход происходит сам собой, поэтому чекбоксы показываем только когда
  // бэк ответил 428: пользователь новый и без согласия аккаунт не создастся.
  // Гейт помнит, какой именно вход повторить после простановки галочек.
  const consent = useLegalConsentGate(legalConsent);

  // Telegram safe area insets
  const { safeAreaInset, contentSafeAreaInset } = useTelegramSDK();
  const safeTop = Math.max(safeAreaInset.top, contentSafeAreaInset.top);
  const safeBottom = Math.max(safeAreaInset.bottom, contentSafeAreaInset.bottom);

  // Получаем URL для возврата после авторизации
  const getReturnUrl = useCallback(() => {
    // Сначала проверяем state от React Router
    const stateFrom = (location.state as { from?: string })?.from;
    if (stateFrom && stateFrom !== '/login') {
      return stateFrom;
    }
    // Затем проверяем сохранённый URL в sessionStorage (от safeRedirectToLogin)
    const savedUrl = getAndClearReturnUrl();
    if (savedUrl && savedUrl !== '/login') {
      return savedUrl;
    }
    // По умолчанию на главную
    return '/';
  }, [location.state]);

  // Fetch branding with unified cache
  const cachedBranding = useMemo(() => getCachedBranding(), []);

  const { data: branding } = useQuery<BrandingInfo>({
    queryKey: ['branding'],
    queryFn: async () => {
      const data = await brandingApi.getBranding();
      setCachedBranding(data);
      await preloadLogo(data);
      setLogoUrl(brandingApi.getLogoUrl(data));
      return data;
    },
    staleTime: 60000,
    initialData: cachedBranding ?? undefined,
    initialDataUpdatedAt: 0,
  });

  // Check if email auth is enabled
  const { data: emailAuthConfig } = useQuery<EmailAuthEnabled>({
    queryKey: ['email-auth-enabled'],
    queryFn: brandingApi.getEmailAuthEnabled,
    staleTime: 60000,
  });
  const isEmailAuthEnabled = emailAuthConfig?.enabled ?? true;

  // Fetch enabled OAuth providers
  const { data: oauthData } = useQuery({
    queryKey: ['oauth-providers'],
    queryFn: authApi.getOAuthProviders,
    staleTime: 60000,
  });
  const oauthProviders = Array.isArray(oauthData?.providers) ? oauthData.providers : [];

  const [oauthLoading, setOauthLoading] = useState<string | null>(null);

  const handleOAuthLogin = async (provider: string) => {
    setError('');
    setOauthLoading(provider);
    try {
      const { authorize_url, state } = await authApi.getOAuthAuthorizeUrl(provider);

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

      if (!saveOAuthState(state, provider)) {
        // Уйти к провайдеру без сохранённого state — значит гарантированно не
        // вернуться в логин: та же ошибка, что и раньше, но без потери страницы.
        throw new Error('OAuth state is not persistable');
      }
      window.location.href = authorize_url;
    } catch {
      setError(t('auth.oauthError', 'Authorization was denied or failed'));
      setOauthLoading(null);
    }
  };

  const appName = branding ? branding.name : import.meta.env.VITE_APP_NAME || 'VPN';
  const appNameMarkup = branding ? (branding.name_markup ?? branding.name) : appName;
  const appLogo = branding?.logo_letter || import.meta.env.VITE_APP_LOGO || 'V';
  const [logoUrl, setLogoUrl] = useState<string | null>(() =>
    branding ? brandingApi.getLogoUrl(branding) : null,
  );

  useEffect(() => {
    let active = true;
    if (!branding?.has_custom_logo) {
      setLogoUrl(null);
      return;
    }
    // Query data may be identical to the cached branding. The blob finishing
    // still needs its own state update, without waiting for a form interaction.
    void preloadLogo(branding).then(() => {
      if (active) setLogoUrl(brandingApi.getLogoUrl(branding));
    });
    return () => {
      active = false;
    };
  }, [branding]);

  useEffect(() => {
    if (isAuthenticated) {
      navigate(getReturnUrl(), { replace: true });
    }
  }, [isAuthenticated, navigate, getReturnUrl]);

  // Try Telegram WebApp authentication on mount (with auto-retry on 401)
  // Wait for auth store initialization to complete to avoid race conditions
  // with stale tokens triggering interceptor refresh/redirect loops
  useEffect(() => {
    // Don't attempt Telegram auth until store initialization is done
    if (isAuthInitializing) return;

    const tryTelegramAuth = async () => {
      const initialInitData = getTelegramInitData();
      if (!isInTelegramWebApp() || !initialInitData) return;

      setIsTelegramWebApp(true);
      setIsLoading(true);

      const MAX_RETRIES = 1;
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        // The bridge may deliver fresh launch data while a rejected attempt waits.
        // Keep this attempt's credential for any subsequent consent confirmation.
        const initData = getTelegramInitData() || initialInitData;
        try {
          await loginWithTelegram(initData);
          navigate(getReturnUrl(), { replace: true });
          return;
        } catch (err) {
          const error = err as { response?: { status?: number } };
          const status = error.response?.status;
          const detail = getApiErrorMessage(err, '');
          if (import.meta.env.DEV)
            console.warn(`Telegram auth attempt ${attempt + 1} failed:`, status, detail);

          // Не ошибка входа, а недостающее согласие: показываем чекбоксы.
          const needsConsent = consent.capture(err, async (accepted) => {
            await loginWithTelegram(initData, accepted);
            navigate(getReturnUrl(), { replace: true });
          });
          if (needsConsent) {
            setIsLoading(false);
            return;
          }

          if (status === 401 && attempt < MAX_RETRIES) {
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }

          // Show backend error detail if available, otherwise generic message
          setError(getLocalizedApiErrorMessage(err, t('auth.telegramRequired'), t));
        }
      }

      setIsLoading(false);
    };

    tryTelegramAuth();
  }, [isAuthInitializing, loginWithTelegram, navigate, t, getReturnUrl, consent.capture]);

  const handleRetryTelegramAuth = () => {
    // Clear ALL cached auth state to prevent stale token/initData loops
    tokenStorage.clearTokens();
    safeSession.removeItem('tapps/launchParams');
    safeSession.removeItem('telegram_init_data');
    safeLocal.removeItem('cabinet-auth');
    safeLocal.removeItem('tg_user_id');

    try {
      // Close miniapp — Telegram will provide fresh initData on reopen
      closeMiniApp();
    } catch {
      // If closeMiniApp fails, force a clean page reload
      window.location.reload();
    }
  };

  const handleEmailSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setError('');

    // Валидация email
    if (!email.trim() || !isValidEmail(email.trim())) {
      setError(t('auth.invalidEmail', 'Please enter a valid email address'));
      return;
    }

    if (authMode === 'register') {
      // Валидация для регистрации
      if (password !== confirmPassword) {
        setError(t('auth.passwordMismatch', 'Passwords do not match'));
        return;
      }
      if (password.length < 8) {
        setError(t('auth.passwordTooShort', 'Password must be at least 8 characters'));
        return;
      }
    }

    setIsLoading(true);

    try {
      if (authMode === 'login') {
        await loginWithEmail(email, password);
        navigate(getReturnUrl(), { replace: true });
      } else {
        const result = await registerWithEmail(
          email,
          password,
          firstName || undefined,
          referralCode || undefined,
          consent.acceptedKeys,
        );
        // Show "check your email" screen
        setRegisteredEmail(result.email);
      }
    } catch (err: unknown) {
      const error = err as { response?: { status?: number } };
      const status = error.response?.status;
      const detail = getApiErrorMessage(err, '');

      // Конфиг чекбоксов мог протухнуть (админ включил гейт между загрузкой страницы
      // и отправкой формы) — показываем недостающие галочки вместо сырой ошибки.
      const needsConsent = consent.capture(err, async (accepted) => {
        const retried = await registerWithEmail(
          email,
          password,
          firstName || undefined,
          referralCode || undefined,
          accepted,
        );
        setRegisteredEmail(retried.email);
      });
      if (needsConsent) {
        setIsLoading(false);
        return;
      }

      if (status === 403 && getApiErrorCode(err) === 'email_auth_disabled') {
        setError(
          t(
            'auth.emailAuthDisabled',
            'Email sign-in is disabled. Use another available sign-in method.',
          ),
        );
      } else if (status === 403 && getApiErrorCode(err) === 'registration_invite_required') {
        setError(
          t(
            'auth.registrationInviteRequired',
            'Registration is by invitation only. Ask the service administrator for an invitation.',
          ),
        );
      } else if (status === 400 && detail.includes('already registered')) {
        setError(t('auth.emailAlreadyRegistered', 'This email is already registered'));
      } else if (status === 401 || status === 403) {
        if (detail.includes('verify your email')) {
          setError(t('auth.emailNotVerified', 'Please verify your email first'));
        } else {
          setError(t('auth.invalidCredentials', 'Invalid email or password'));
        }
      } else if (status === 429) {
        setError(t('auth.tooManyAttempts', 'Too many attempts. Please try again later'));
      } else {
        setError(getLocalizedApiErrorMessage(err, t('common.error'), t));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setForgotPasswordError('');

    if (!forgotPasswordEmail.trim() || !isValidEmail(forgotPasswordEmail.trim())) {
      setForgotPasswordError(t('auth.invalidEmail', 'Please enter a valid email address'));
      return;
    }

    setForgotPasswordLoading(true);
    try {
      await authApi.forgotPassword(forgotPasswordEmail.trim());
      setForgotPasswordSent(true);
    } catch (err: unknown) {
      setForgotPasswordError(getLocalizedApiErrorMessage(err, t('common.error'), t));
    } finally {
      setForgotPasswordLoading(false);
    }
  };

  const closeForgotPasswordModal = () => {
    setShowForgotPassword(false);
    setForgotPasswordEmail('');
    setForgotPasswordSent(false);
    setForgotPasswordError('');
  };

  return (
    <div
      className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-4 py-8 sm:px-6 lg:px-8"
      style={{
        paddingTop:
          safeTop > 0 ? `${safeTop + 16}px` : 'calc(1rem + env(safe-area-inset-top, 0px))',
        paddingBottom:
          safeBottom > 0 ? `${safeBottom + 16}px` : 'calc(1rem + env(safe-area-inset-bottom, 0px))',
      }}
    >
      {/* Flat background — the previous two layered gradients (linear
          + accent radial halo) read as the airdrop / crypto aesthetic
          PRODUCT.md explicitly anti-references. Body bg-dark-950 carries
          the surface alone. */}

      {/* Language switcher */}
      <div
        className="fixed right-3 z-50"
        style={{
          top: safeTop > 0 ? `${safeTop + 12}px` : 'calc(12px + env(safe-area-inset-top, 0px))',
        }}
      >
        <LanguageSwitcher />
      </div>

      <div className="relative w-full max-w-md space-y-5">
        {/* Logo & branding */}
        <div className="text-center">
          {/* data-intro-home: навигации на входе нет — точка заставки садится в логотип */}
          <div
            data-intro-home=""
            className="relative mx-auto mb-3 flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-dark-700/50 bg-dark-800/80 shadow-md"
          >
            {/* Letter fallback */}
            <span
              className={`absolute text-lg font-bold text-accent-400 transition-opacity duration-200 ${branding?.has_custom_logo && logoLoaded ? 'opacity-0' : 'opacity-100'}`}
            >
              {appLogo}
            </span>
            {/* Logo image */}
            {branding?.has_custom_logo && logoUrl && (
              <img
                src={logoUrl}
                alt={appName || 'Logo'}
                className={`absolute h-full w-full object-contain transition-opacity duration-200 ${logoLoaded ? 'opacity-100' : 'opacity-0'}`}
                onLoad={() => setLogoLoaded(true)}
              />
            )}
          </div>
          {appName && (
            <h1 className="text-2xl font-bold text-dark-50">
              <BrandName markup={appNameMarkup} />
            </h1>
          )}

          {/* Referral Banner */}
          {referralCode && isEmailAuthEnabled && (
            <div className="mt-3 rounded-xl border border-accent-500/30 bg-accent-500/10 p-2.5">
              <div className="flex items-center justify-center gap-2 text-accent-400">
                <UsersIcon className="h-4 w-4 flex-shrink-0" />
                <span className="text-xs font-medium">{t('auth.referralInvite')}</span>
              </div>
            </div>
          )}
        </div>

        {/* Экран согласия: бэк ответил 428 на автоматический Telegram-вход или регистрацию */}
        {consent.pending ? (
          <LegalConsentGate gate={consent} />
        ) : /* Check Email Screen */
        registeredEmail ? (
          <CheckEmailCard
            email={registeredEmail}
            onBackToLogin={() => {
              setRegisteredEmail(null);
              setAuthMode('login');
            }}
            onChangeEmail={() => {
              // Адрес остаётся в поле: чаще всего его не меняют, а правят опечатку.
              setEmail(registeredEmail);
              setRegisteredEmail(null);
              setAuthMode('register');
              setShowEmailForm(true);
            }}
          />
        ) : (
          /* Main auth card */
          <div className="card">
            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-error-500/30 bg-error-500/10 px-4 py-2.5 text-sm text-error-400"
              >
                {error}
              </div>
            )}

            {/* Telegram auth section */}
            <div className="space-y-3">
              {isLoading && isTelegramWebApp ? (
                <div className="py-6 text-center">
                  <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-accent-500 border-t-transparent" />
                  <p className="text-sm text-dark-400">{t('auth.authenticating')}</p>
                </div>
              ) : isTelegramWebApp && error ? (
                <div className="space-y-3 text-center">
                  <button
                    onClick={handleRetryTelegramAuth}
                    className="btn-primary mx-auto flex items-center gap-2 px-5 py-2.5"
                  >
                    <RefreshIcon className="h-4 w-4" />
                    {t('auth.tryAgain')}
                  </button>
                  <p className="text-xs text-dark-500">
                    {t(
                      'auth.telegramReopenHint',
                      'If the problem persists, close and reopen the app',
                    )}
                  </p>
                </div>
              ) : (
                <TelegramLoginButton referralCode={referralCode || undefined} />
              )}
            </div>

            {/* OAuth providers - compact icon row */}
            {oauthProviders.length > 0 && (
              <>
                <div className="my-4 flex items-center gap-3">
                  <div className="h-px flex-1 bg-dark-700" />
                  <span className="text-xs text-dark-500">{t('auth.or', 'or')}</span>
                  <div className="h-px flex-1 bg-dark-700" />
                </div>
                <div className="flex items-stretch gap-2">
                  {oauthProviders.map((provider) => (
                    <button
                      key={provider.name}
                      type="button"
                      onClick={() => handleOAuthLogin(provider.name)}
                      disabled={oauthLoading !== null}
                      className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border border-dark-700 bg-dark-800/80 py-2.5 transition-all hover:border-dark-600 hover:bg-dark-700 disabled:opacity-50"
                      title={provider.display_name}
                    >
                      {oauthLoading === provider.name ? (
                        <span className="h-5 w-5 animate-spin rounded-full border-2 border-dark-400 border-t-white" />
                      ) : (
                        <OAuthProviderIcon provider={provider.name} className="h-5 w-5" />
                      )}
                      <span className="text-[10px] leading-none text-dark-500">
                        {provider.display_name}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {/* Email auth section - collapsible */}
            {isEmailAuthEnabled && (
              <>
                <div className="my-4 flex items-center gap-3">
                  <div className="h-px flex-1 bg-dark-700" />
                  <button
                    type="button"
                    onClick={() => setShowEmailForm(!showEmailForm)}
                    className="flex items-center gap-1.5 rounded-full border border-dark-700 bg-dark-800/60 px-3.5 py-1.5 text-xs font-medium text-dark-300 transition-all hover:border-dark-600 hover:bg-dark-700 hover:text-dark-200"
                  >
                    <EmailIcon className="h-3.5 w-3.5 text-dark-400" />
                    <span>{t('auth.loginWithEmail')}</span>
                    <ChevronDownIcon
                      className={`h-3 w-3 text-dark-400 transition-transform duration-300 ${showEmailForm ? 'rotate-180' : ''}`}
                    />
                  </button>
                  <div className="h-px flex-1 bg-dark-700" />
                </div>

                {/* Collapsible email form */}
                <div
                  className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${
                    showEmailForm ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                  }`}
                  style={{ transform: 'translateZ(0)' }}
                >
                  <div className="overflow-hidden">
                    <div className="space-y-4 pb-1 pt-1">
                      {showForgotPassword ? (
                        /* Forgot password screen - replaces login/register */
                        forgotPasswordSent ? (
                          <div className="space-y-4 text-center">
                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-success-500/20">
                              <EmailIcon className="h-6 w-6 text-success-400" />
                            </div>
                            <p className="text-sm font-medium text-dark-100">
                              {t('auth.checkEmail', 'Check your email')}
                            </p>
                            <p className="text-xs text-dark-400">
                              {t(
                                'auth.passwordResetSent',
                                'If an account exists with this email, we sent password reset instructions.',
                              )}
                            </p>
                            {/* Тот же тупик, что и после регистрации: письма нет,
                                и человек не знает, где смотреть. */}
                            <p className="rounded-xl border border-dark-700 bg-dark-800/60 p-3 text-left text-xs leading-relaxed text-dark-400">
                              {t('auth.spamHint')}
                            </p>
                            <button
                              type="button"
                              onClick={closeForgotPasswordModal}
                              className="text-sm text-accent-400 transition-colors hover:text-accent-300"
                            >
                              {t('common.back', 'Back')}
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-4">
                            <p className="text-center text-sm text-dark-400">
                              {t(
                                'auth.forgotPasswordHint',
                                'Enter your email and we will send you instructions to reset your password.',
                              )}
                            </p>
                            <form onSubmit={handleForgotPassword} className="space-y-3">
                              <div>
                                <label htmlFor="forgotEmail" className="label">
                                  {t('auth.email')}
                                </label>
                                <input
                                  id="forgotEmail"
                                  type="email"
                                  value={forgotPasswordEmail}
                                  onChange={(e) => setForgotPasswordEmail(e.target.value)}
                                  placeholder="you@example.com"
                                  className="input"
                                  autoFocus
                                />
                              </div>
                              {forgotPasswordError && (
                                <p className="text-sm text-error-400">{forgotPasswordError}</p>
                              )}
                              <button
                                type="submit"
                                disabled={forgotPasswordLoading}
                                className="btn-primary w-full py-2.5"
                              >
                                {forgotPasswordLoading ? (
                                  <span className="flex items-center justify-center gap-2">
                                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                                    {t('common.loading')}
                                  </span>
                                ) : (
                                  t('auth.sendResetLink', 'Send reset link')
                                )}
                              </button>
                            </form>
                            <div className="text-center">
                              <button
                                type="button"
                                onClick={closeForgotPasswordModal}
                                className="text-sm text-dark-400 transition-colors hover:text-dark-200"
                              >
                                {t('common.back', 'Back')}
                              </button>
                            </div>
                          </div>
                        )
                      ) : (
                        /* Normal login / register */
                        <>
                          <div className="flex rounded-lg bg-dark-800 p-1">
                            <button
                              type="button"
                              className={`flex-1 rounded-md py-2 text-sm font-medium transition-all ${
                                authMode === 'login'
                                  ? 'bg-accent-500 text-on-accent'
                                  : 'text-dark-400 hover:text-dark-200'
                              }`}
                              onClick={() => setAuthMode('login')}
                            >
                              {t('auth.login')}
                            </button>
                            <button
                              type="button"
                              className={`flex-1 rounded-md py-2 text-sm font-medium transition-all ${
                                authMode === 'register'
                                  ? 'bg-accent-500 text-on-accent'
                                  : 'text-dark-400 hover:text-dark-200'
                              }`}
                              onClick={() => setAuthMode('register')}
                            >
                              {t('auth.register', 'Register')}
                            </button>
                          </div>

                          <form className="space-y-3" onSubmit={handleEmailSubmit}>
                            {authMode === 'register' && (
                              <div>
                                <label htmlFor="firstName" className="label">
                                  {t('auth.firstName', 'First Name')}
                                </label>
                                <input
                                  id="firstName"
                                  name="firstName"
                                  type="text"
                                  autoComplete="given-name"
                                  className="input"
                                  placeholder={t(
                                    'auth.firstNamePlaceholder',
                                    'Your name (optional)',
                                  )}
                                  value={firstName}
                                  onChange={(e) => setFirstName(e.target.value)}
                                />
                              </div>
                            )}

                            <div>
                              <label htmlFor="email" className="label">
                                {t('auth.email')}
                              </label>
                              <input
                                id="email"
                                name="email"
                                type="email"
                                autoComplete="email"
                                required
                                className="input"
                                placeholder="you@example.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                              />
                            </div>

                            <div>
                              <label htmlFor="password" className="label">
                                {t('auth.password')}
                              </label>
                              <input
                                id="password"
                                name="password"
                                type="password"
                                autoComplete={
                                  authMode === 'login' ? 'current-password' : 'new-password'
                                }
                                required
                                className="input"
                                placeholder="••••••••"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                              />
                              {authMode === 'register' &&
                                password.length > 0 &&
                                password.length < 8 && (
                                  <p className="mt-1.5 text-xs text-error-400">
                                    {t(
                                      'auth.passwordTooShort',
                                      'Password must be at least 8 characters',
                                    )}
                                  </p>
                                )}
                            </div>

                            {authMode === 'register' && (
                              <div>
                                <label htmlFor="confirmPassword" className="label">
                                  {t('auth.confirmPassword', 'Confirm Password')}
                                </label>
                                <input
                                  id="confirmPassword"
                                  name="confirmPassword"
                                  type="password"
                                  autoComplete="new-password"
                                  required
                                  className="input"
                                  placeholder="••••••••"
                                  value={confirmPassword}
                                  onChange={(e) => setConfirmPassword(e.target.value)}
                                />
                              </div>
                            )}

                            {authMode === 'register' && (
                              <LegalConsent
                                documents={consent.documents}
                                accepted={consent.accepted}
                                onChange={consent.toggle}
                                disabled={isLoading}
                                className="pt-1"
                              />
                            )}

                            <button
                              type="submit"
                              disabled={
                                isLoading || (authMode === 'register' && !consent.allAccepted)
                              }
                              className="btn-primary w-full py-2.5"
                            >
                              {isLoading ? (
                                <span className="flex items-center justify-center gap-2">
                                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                                  {t('common.loading')}
                                </span>
                              ) : authMode === 'login' ? (
                                t('auth.login')
                              ) : (
                                t('auth.register', 'Register')
                              )}
                            </button>
                          </form>

                          {authMode === 'register' && (
                            <p className="text-center text-xs text-dark-500">
                              {t(
                                'auth.verificationEmailNotice',
                                'After registration, a verification email will be sent to your address',
                              )}
                            </p>
                          )}

                          {authMode === 'login' && (
                            <div className="text-center">
                              <button
                                type="button"
                                onClick={() => setShowForgotPassword(true)}
                                className="text-sm text-accent-400 transition-colors hover:text-accent-300"
                              >
                                {t('auth.forgotPassword', 'Forgot password?')}
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* ─── Юридические ссылки ─── */}
      <div className="relative w-full max-w-md space-y-2 pb-6 pt-2 text-center">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <a
            href="https://t.me/berlinconnection_news"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-dark-400 transition-colors hover:text-dark-200"
          >
            Новости
          </a>
          <span className="text-xs text-dark-600">·</span>
          <a
            href="https://berlin-connection.ru/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-dark-400 transition-colors hover:text-dark-200"
          >
            Сайт
          </a>
          <span className="text-xs text-dark-600">·</span>
          <a
            href="https://t.me/berlinazure"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-dark-400 transition-colors hover:text-dark-200"
          >
            Поддержка
          </a>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <a
            href="https://berlin-connection.ru/docs/#agreement"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-dark-400 transition-colors hover:text-dark-200"
          >
            Публичная оферта
          </a>
          <span className="text-xs text-dark-600">·</span>
          <a
            href="https://berlin-connection.ru/docs/#policy"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-dark-400 transition-colors hover:text-dark-200"
          >
            Политика конфиденциальности
          </a>
          <span className="text-xs text-dark-600">·</span>
          <a
            href="https://berlin-connection.ru/docs/#soglasie"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-dark-400 transition-colors hover:text-dark-200"
          >
            Согласие на обработку ПДн
          </a>
          <span className="text-xs text-dark-600">·</span>
          <a
            href="https://berlin-connection.ru/docs/#contacts"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-dark-400 transition-colors hover:text-dark-200"
          >
            Контакты и реквизиты
          </a>
        </div>
      </div>
    </div>
  );
}
