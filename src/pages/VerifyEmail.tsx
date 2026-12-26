import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { CheckIcon, CloseIcon } from '../components/icons';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { authApi } from '../api/auth';
import { useAuthStore } from '../store/auth';
import { useShallow } from 'zustand/shallow';
import { consumeCampaignSlug, getPendingCampaignSlug } from '../utils/campaign';
import { tokenStorage } from '../utils/token';
import { isLoginRequiredToVerify } from '../utils/emailProof';

import LanguageSwitcher from '../components/LanguageSwitcher';

export default function VerifyEmail() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState<
    'loading' | 'success' | 'password-cleared' | 'login-required' | 'error'
  >('loading');
  const [error, setError] = useState('');
  // Address of the account handed over by this link: the new password is set by a reset link.
  const [confirmedEmail, setConfirmedEmail] = useState<string | null>(null);
  const [resetState, setResetState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const { setTokens, setUser, checkAdminStatus, isAuthenticated, logout } = useAuthStore(
    useShallow((state) => ({
      setTokens: state.setTokens,
      setUser: state.setUser,
      checkAdminStatus: state.checkAdminStatus,
      isAuthenticated: state.isAuthenticated,
      logout: state.logout,
    })),
  );
  const hasVerified = useRef(false);

  useEffect(() => {
    if (hasVerified.current) return;

    const token = searchParams.get('token');

    if (!token) {
      setStatus('error');
      setError(t('common.error'));
      return;
    }

    hasVerified.current = true;
    let redirectTimer: ReturnType<typeof setTimeout>;

    const verify = async () => {
      try {
        const campaignSlug = getPendingCampaignSlug();
        const response = await authApi.verifyEmail(token, campaignSlug);
        consumeCampaignSlug();
        // Save tokens and log user in
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        setTokens(response.access_token, response.refresh_token);
        setUser(response.user);
        if (response.campaign_bonus) {
          useAuthStore.setState({ pendingCampaignBonus: response.campaign_bonus });
        }
        checkAdminStatus();
        if (response.password_cleared) {
          // The password set before confirmation is gone: say so instead of redirecting.
          setConfirmedEmail(response.user.email);
          setStatus('password-cleared');
          return;
        }
        setStatus('success');
        // Redirect to dashboard after short delay
        redirectTimer = setTimeout(() => navigate('/', { replace: true }), 1500);
      } catch (err: unknown) {
        // The link stays valid: after signing in with Telegram or a social login
        // this page repeats the request with that session.
        setStatus(isLoginRequiredToVerify(err) ? 'login-required' : 'error');
        setError(getLocalizedApiErrorMessage(err, t('emailVerification.failed'), t));
      }
    };

    verify();

    return () => clearTimeout(redirectTimer);
  }, [searchParams, t, navigate, setTokens, setUser, checkAdminStatus]);

  // A password, auto-login or merge session does not count: sign in again with
  // Telegram or a social login, then come back to this link.
  const signInAgain = () => {
    const from = `/verify-email?token=${encodeURIComponent(searchParams.get('token') ?? '')}`;
    if (isAuthenticated) logout();
    navigate('/login', { replace: true, state: { from } });
  };

  const sendResetLink = async () => {
    if (!confirmedEmail || resetState === 'sending') return;
    setResetState('sending');
    try {
      await authApi.forgotPassword(confirmedEmail);
      setResetState('sent');
    } catch {
      setResetState('error');
    }
  };

  return (
    <div className="min-h-viewport flex items-center justify-center bg-dark-950 px-4 py-8 sm:py-12">
      {/* Language switcher in corner */}
      <div className="fixed right-4 top-4 z-50">
        <LanguageSwitcher />
      </div>

      <div className="w-full max-w-md text-center">
        {status === 'loading' && (
          <div>
            <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-2 border-accent-500 border-t-transparent"></div>
            <h2 className="text-lg font-semibold text-dark-50 sm:text-xl">
              {t('emailVerification.verifying')}
            </h2>
            <p className="mt-2 text-sm text-dark-400 sm:text-base">
              {t('emailVerification.pleaseWait')}
            </p>
          </div>
        )}

        {status === 'success' && (
          <div>
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-success-500/10 text-success-500">
              <CheckIcon className="h-7 w-7" />
            </div>
            <h2 className="text-lg font-semibold text-dark-50 sm:text-xl">
              {t('emailVerification.success')}
            </h2>
            <p className="mt-2 text-sm text-dark-400 sm:text-base">
              {t('emailVerification.redirecting', 'Redirecting to dashboard...')}
            </p>
            <div className="mt-4">
              <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-accent-500 border-t-transparent"></div>
            </div>
          </div>
        )}

        {status === 'password-cleared' && (
          <div>
            <div className="mb-4 text-5xl text-success-500 sm:text-6xl">✓</div>
            <h2 className="text-lg font-semibold text-dark-50 sm:text-xl">
              {t('emailVerification.success')}
            </h2>
            <p className="mt-2 text-sm text-dark-400 sm:text-base">
              {t('auth.emailConfirmedSetPassword')}
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <Link to="/" replace className="btn-primary">
                {t('landing.goToCabinet')}
              </Link>
              {confirmedEmail &&
                (resetState === 'sent' ? (
                  <p role="status" className="text-sm text-success-400">
                    {t('auth.passwordResetSent')}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={sendResetLink}
                    disabled={resetState === 'sending'}
                    className="btn-secondary"
                  >
                    {t('auth.sendResetLink')}
                  </button>
                ))}
              {resetState === 'error' && (
                <p role="alert" className="text-sm text-error-400">
                  {t('common.error')}
                </p>
              )}
            </div>
          </div>
        )}

        {status === 'login-required' && (
          <div>
            <div className="mb-4 text-5xl text-warning-500 sm:text-6xl">!</div>
            <h2 className="text-lg font-semibold text-dark-50 sm:text-xl">
              {t('emailVerification.title')}
            </h2>
            <p className="mt-2 text-sm text-dark-400 sm:text-base">{error}</p>
            <div className="mt-6">
              <button type="button" onClick={signInAgain} className="btn-primary">
                {t('emailVerification.signInAgain')}
              </button>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div>
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-error-500/10 text-error-500">
              <CloseIcon className="h-7 w-7" />
            </div>
            <h2 className="text-lg font-semibold text-dark-50 sm:text-xl">
              {t('emailVerification.failed')}
            </h2>
            <p className="mt-2 text-sm text-dark-400 sm:text-base">{error}</p>
            <div className="mt-6">
              <Link to="/login" className="btn-secondary">
                {t('emailVerification.goToLogin')}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
