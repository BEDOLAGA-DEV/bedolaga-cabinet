import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { CloseIcon } from '../components/icons';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../store/auth';
import { useLegalConsentGate } from '../hooks/useLegalConsentGate';
import LegalConsentGate from '../components/LegalConsentGate';

export default function TelegramCallback() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState('');
  const loginWithTelegramWidget = useAuthStore((state) => state.loginWithTelegramWidget);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const consent = useLegalConsentGate();

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/');
      return;
    }

    const authenticate = async () => {
      // Get auth data from URL params
      const id = searchParams.get('id');
      const firstName = searchParams.get('first_name');
      const lastName = searchParams.get('last_name');
      const username = searchParams.get('username');
      const photoUrl = searchParams.get('photo_url');
      const authDate = searchParams.get('auth_date');
      const hash = searchParams.get('hash');

      // Validate required fields
      if (!id || !firstName || !authDate || !hash) {
        setError(t('auth.telegramRequired'));
        return;
      }

      // Parse and validate numeric fields
      const parsedId = parseInt(id, 10);
      const parsedAuthDate = parseInt(authDate, 10);

      if (Number.isNaN(parsedId) || Number.isNaN(parsedAuthDate)) {
        setError(t('auth.telegramRequired'));
        return;
      }

      const widgetData = {
        id: parsedId,
        first_name: firstName,
        last_name: lastName || undefined,
        username: username || undefined,
        photo_url: photoUrl || undefined,
        auth_date: parsedAuthDate,
        hash: hash,
      };

      try {
        await loginWithTelegramWidget(widgetData);
        navigate('/');
      } catch (err: unknown) {
        // Новый пользователь без согласия: бэк ответил 428, показываем чекбоксы
        // и повторяем тот же payload виджета с галочками.
        const needsConsent = consent.capture(err, async (accepted) => {
          await loginWithTelegramWidget(widgetData, accepted);
          navigate('/');
        });
        if (needsConsent) return;
        setError(getLocalizedApiErrorMessage(err, t('common.error'), t));
      }
    };

    authenticate();
  }, [searchParams, loginWithTelegramWidget, navigate, isAuthenticated, t, consent.capture]);

  if (consent.pending) {
    return (
      <div className="min-h-viewport flex items-center justify-center bg-dark-950 px-4 py-8">
        <div className="w-full max-w-md">
          <LegalConsentGate gate={consent} />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-viewport flex items-center justify-center bg-dark-950 px-4 py-8">
        <div className="w-full max-w-md text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-error-500/10 text-error-500">
            <CloseIcon className="h-7 w-7" />
          </div>
          <h2 className="mb-2 text-lg font-semibold text-dark-50">{t('auth.loginFailed')}</h2>
          <p className="mb-6 text-sm text-dark-400">{error}</p>
          <button onClick={() => navigate('/login')} className="btn-primary">
            {t('auth.tryAgain')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-viewport flex items-center justify-center bg-dark-950">
      <div className="text-center">
        <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-2 border-accent-500 border-t-transparent"></div>
        <h2 className="text-lg font-semibold text-dark-50">{t('auth.authenticating')}</h2>
        <p className="mt-2 text-sm text-dark-400">{t('common.loading')}</p>
      </div>
    </div>
  );
}
