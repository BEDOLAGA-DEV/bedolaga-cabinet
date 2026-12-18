import PaymentPhoneInput, {
  requiresPaymentPhone,
  isValidPaymentPhone,
} from '@/components/PaymentPhoneInput';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';

import { useAuthStore } from '../store/auth';
import { balanceApi } from '../api/balance';
import { useCurrency } from '../hooks/useCurrency';
import { checkRateLimit, getRateLimitResetTime, RATE_LIMIT_KEYS } from '../utils/rateLimit';
import { useCloseOnSuccessNotification } from '../store/successNotification';
import { useHaptic, usePlatform } from '@/platform';
import { staggerContainer, staggerItem } from '@/components/motion/transitions';
import type { PaymentMethod, PaymentMethodOption } from '../types';
import BentoCard from '../components/ui/BentoCard';
import { saveTopUpPendingInfo } from '../utils/topUpStorage';
import { getSafeRedirectPath } from '../utils/safeRedirect';
import { openPaymentUrl } from '../utils/openPaymentUrl';
import { getApiErrorMessage } from '../utils/api-error';
import { copyToClipboard } from '@/utils/clipboard';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { savedMethodChannel } from '@/components/SavedPaymentMethod';
import { SavedCardPicker } from '@/components/SavedCardPicker';
import {
  CardIcon,
  CheckIcon,
  CopyIcon,
  CryptoIcon,
  ExclamationIcon,
  ExternalLinkIcon,
  SparklesIcon,
  StarIcon,
} from '@/components/icons';

const getMethodIcon = (methodId: string) => {
  const id = methodId.toLowerCase();
  if (id.includes('stars')) return <StarIcon />;
  if (id.includes('crypto') || id.includes('ton') || id.includes('usdt')) return <CryptoIcon />;
  return <CardIcon />;
};

const getPreferredOptionId = (options?: PaymentMethod['options']) => {
  if (!options || options.length === 0) return null;

  const sbpOption = options.find((option) => {
    const normalizedId = option.id.toLowerCase();
    const normalizedName = option.name.toLowerCase();
    return (
      normalizedId.includes('sbp') ||
      normalizedName.includes('сбп') ||
      normalizedName.includes('sbp')
    );
  });

  return sbpOption?.id ?? options[0].id;
};

const sortOptionsWithSbpFirst = (options?: PaymentMethod['options']) => {
  if (!options || options.length <= 1) return options ?? [];

  const isPreferredOption = (option: PaymentMethodOption) => {
    const normalizedId = option.id.toLowerCase();
    const normalizedName = option.name.toLowerCase();
    return (
      normalizedId.includes('sbp') ||
      normalizedName.includes('сбп') ||
      normalizedName.includes('sbp')
    );
  };

  return [...options].sort((left, right) => {
    const leftIsPreferred = isPreferredOption(left);
    const rightIsPreferred = isPreferredOption(right);

    if (leftIsPreferred === rightIsPreferred) return 0;
    return leftIsPreferred ? -1 : 1;
  });
};

export default function TopUpAmount() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { methodId } = useParams<{ methodId: string }>();
  const [searchParams] = useSearchParams();
  const { formatAmount, currencySymbol, convertAmount, convertToRub, targetCurrency } =
    useCurrency();
  const { openInvoice, openTelegramLink, openLink, platform } = usePlatform();
  const haptic = useHaptic();
  const inputRef = useRef<HTMLInputElement>(null);

  const returnTo = searchParams.get('returnTo');
  const initialAmountRubles = searchParams.get('amount')
    ? parseFloat(searchParams.get('amount')!)
    : undefined;

  // Fetch payment methods with a real query (dedupes with the method-selection page and
  // Balance via the shared ['payment-methods'] key). A non-reactive getQueryData read used
  // to dead-end on an infinite spinner whenever the cache was cold — reload, browser-back
  // from the provider page, or a deep link straight to this route.
  const { data: methods, isLoading: isMethodsLoading } = useQuery({
    queryKey: ['payment-methods'],
    queryFn: balanceApi.getPaymentMethods,
  });
  const method = methods?.find((m) => m.id === methodId);

  const isYooKassa = method?.id === 'yookassa';
  const supportsSaved =
    isYooKassa && method.options?.some((option) => ['card', 'sbp'].includes(option.id));
  const canLink = isYooKassa && method.options?.some((option) => option.id === 'link_method');
  const { data: savedCards, isLoading: loadingCards } = useQuery({
    queryKey: ['saved-cards'],
    queryFn: balanceApi.getSavedCards,
    enabled: Boolean(supportsSaved),
  });
  const cards =
    supportsSaved && savedCards?.topup_enabled
      ? savedCards.cards
          .filter(
            (item) =>
              item.id > 0 &&
              (item.method_type === 'bank_card' || canLink) &&
              method.options?.some((option) => option.id === savedMethodChannel(item.method_type)),
          )
          .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id)
      : [];
  const [pickedCardId, setPickedCardId] = useState<number | null>(null);
  const [useExternalOption, setUseExternalOption] = useState(false);
  const pickedCard = cards.find((card) => card.id === pickedCardId) ?? cards[0];
  const usingSavedCard = Boolean(
    pickedCard && !useExternalOption && (pickedCardId === null || pickedCard.id === pickedCardId),
  );
  const missingCard = Boolean(
    isYooKassa && !useExternalOption && pickedCardId !== null && pickedCard?.id !== pickedCardId,
  );

  const handleNavigateBack = useCallback(() => {
    navigate(-1);
  }, [navigate]);

  const handleSuccess = useCallback(() => {
    // returnTo arrives via query string — validate as an in-app path before
    // navigate(), otherwise an absolute or encoded URL produces ugly
    // path artefacts in the URL bar. The validator returns '/' for invalid
    // input; treat that case as "no returnTo" and use the /balance default.
    const safe = getSafeRedirectPath(returnTo);
    navigate(returnTo && safe !== '/' ? safe : '/balance', { replace: true });
  }, [navigate, returnTo]);

  // Keyboard: Escape to go back
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        handleNavigateBack();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleNavigateBack]);

  // Auto-redirect when success notification appears (e.g., balance topped up via WebSocket)
  useCloseOnSuccessNotification(handleSuccess);

  const getInitialAmount = (): string => {
    if (!initialAmountRubles || initialAmountRubles <= 0) return '';
    const converted = convertAmount(initialAmountRubles);
    return targetCurrency === 'IRR' || targetCurrency === 'RUB'
      ? Math.ceil(converted).toString()
      : converted.toFixed(2);
  };

  const initialDisplayAmount = getInitialAmount();
  const userEmail = useAuthStore((state) => state.user?.email);
  const [paymentEmail, setPaymentEmail] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const customerEmail = paymentEmail ?? userEmail ?? '';
  const [amount, setAmount] = useState(initialDisplayAmount);
  const [error, setError] = useState<string | null>(null);
  const [selectedOption, setSelectedOption] = useState<string | null>(
    getPreferredOptionId(method?.options),
  );
  const checkoutOption = canLink && (pickedCard || missingCard) ? 'link_method' : selectedOption;
  const [paymentPhone, setPaymentPhone] = useState('');
  const needsPaymentPhone = requiresPaymentPhone(method?.id, selectedOption);
  useEffect(() => {
    setPaymentPhone('');
  }, [method?.id, selectedOption]);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [qrPayload, setQrPayload] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  // Canonical RUB amount when the user picked a quick-amount chip. The input shows a
  // rounded display-currency value; validating/charging the canonical RUB avoids the FX
  // round-trip that could push a min-amount chip just below the allowed minimum. Cleared
  // as soon as the user edits the field by hand.
  const [quickRub, setQuickRub] = useState<number | null>(null);

  // Once methods have loaded, redirect to method selection if this method id is unknown.
  useEffect(() => {
    if (methods && !method) {
      const params = new URLSearchParams();
      const amount = searchParams.get('amount');
      const rt = searchParams.get('returnTo');
      if (amount) params.set('amount', amount);
      if (rt) params.set('returnTo', rt);
      const qs = params.toString();
      navigate(`/balance/top-up${qs ? `?${qs}` : ''}`, { replace: true });
    }
  }, [methods, method, navigate, searchParams]);

  useEffect(() => {
    if (!method?.options || method.options.length === 0) {
      if (selectedOption !== null) {
        setSelectedOption(null);
      }
      return;
    }

    const optionExists = method.options.some((option) => option.id === selectedOption);
    if (!optionExists) {
      setSelectedOption(getPreferredOptionId(method.options));
    }
  }, [method?.id, method?.options, selectedOption]);

  const starsPaymentMutation = useMutation({
    mutationFn: (amountKopeks: number) => balanceApi.createStarsInvoice(amountKopeks),
    onSuccess: async (data) => {
      if (!data.invoice_url) {
        setError(t('balance.errors.noPaymentLink'));
        return;
      }
      try {
        const status = await openInvoice(data.invoice_url);
        if (status === 'paid') {
          haptic.notification('success');
          setError(null);
          handleSuccess();
        } else if (status === 'failed') {
          haptic.notification('error');
          setError(t('wheel.starsPaymentFailed'));
        }
      } catch (e) {
        setError(t('balance.errors.generic', { details: String(e) }));
      }
    },
    onError: (err: unknown) => {
      haptic.notification('error');
      setError(getLocalizedApiErrorMessage(err, t('balance.errors.invoiceFailed'), t));
    },
  });

  const topUpMutation = useMutation<
    {
      payment_id: string;
      payment_url?: string;
      invoice_url?: string;
      amount_kopeks: number;
      amount_rubles: number;
      status: string;
      expires_at: string | null;
      savedCardTopUp?: boolean;
      qr_payload?: string | null;
    },
    unknown,
    { amountKopeks: number; hosted: boolean }
  >({
    mutationFn: async ({ amountKopeks, hosted }) => {
      if (!method) throw new Error('Method not loaded');
      if (hosted) return balanceApi.createTopUp(amountKopeks, method.id, 'link_method');
      if (usingSavedCard && pickedCard) {
        const payment = await balanceApi.createSavedCardTopUp(amountKopeks, pickedCard.id);
        return { ...payment, savedCardTopUp: true };
      }
      if (method.id === 'antilopay') {
        return balanceApi.createTopUp(
          amountKopeks,
          method.id,
          selectedOption || undefined,
          customerEmail.trim(),
        );
      }
      if (needsPaymentPhone)
        return balanceApi.createTopUp(
          amountKopeks,
          method.id,
          selectedOption || undefined,
          undefined,
          paymentPhone.trim(),
        );
      return balanceApi.createTopUp(amountKopeks, method.id, checkoutOption || undefined);
    },
    onSuccess: (data) => {
      const redirectUrl = data.payment_url || data.invoice_url;
      if (redirectUrl) {
        // Save payment info for the result page (do BEFORE possible redirect,
        // иначе после window.location.href этот код не выполнится).
        if (method && data.payment_id) {
          const methodKey = method.id.toLowerCase().replace(/-/g, '_');
          const displayName =
            method.name || t(`balance.paymentMethods.${methodKey}.name`, { defaultValue: '' });
          saveTopUpPendingInfo({
            amount_kopeks: data.amount_kopeks,
            method_id: method.id,
            method_name: displayName,
            payment_id: data.payment_id,
            created_at: Date.now(),
          });
        }

        if (data.savedCardTopUp) {
          navigate('/balance/top-up/result?method=yookassa', { replace: true });
          return;
        }

        // t.me/ URL (Telegram Stars, CryptoBot) — всегда через нативный
        // handler (openInvoice / openTelegramLink в setPaymentUrl-ветке).
        // Stars уже отбит раньше через starsPaymentMutation, здесь — защита
        // на случай CryptoBot и других Telegram-deep-link провайдеров.
        // toLowerCase для устойчивости к редким провайдерам, которые могут вернуть
        // URL в нестандартном регистре. Также покрываем tg:// scheme на всякий случай.
        const lowerUrl = redirectUrl.toLowerCase();
        const isTelegramDeepLink =
          lowerUrl.startsWith('https://t.me/') ||
          lowerUrl.startsWith('http://t.me/') ||
          lowerUrl.startsWith('tg://');
        // Свой экран оплаты: QR показываем здесь же — уводить на страницу провайдера незачем.
        if (data.qr_payload) {
          setQrPayload(data.qr_payload);
          setPaymentUrl(redirectUrl);
          return;
        }

        if (method?.open_url_direct && !isTelegramDeepLink) {
          // In the Telegram WebView, same-container navigation to the provider page breaks
          // when it hands off to a bank app via a custom scheme (SBP) — Android shows
          // ERR_UNKNOWN_URL_SCHEME, iOS opens nothing (bug #654272). Open externally there;
          // on web keep same-tab navigation.
          openPaymentUrl(redirectUrl, platform, openLink);
          return;
        }

        setPaymentUrl(redirectUrl);
      }
    },
    onError: (err: unknown) => {
      const detail = getApiErrorMessage(err, '');
      setError(
        detail.includes('not yet implemented')
          ? t('balance.useBot')
          : getLocalizedApiErrorMessage(err, t('common.error'), t),
      );
    },
  });

  // Auto-focus input (only on desktop — mobile keyboard hides bottom nav)
  useEffect(() => {
    if (platform === 'telegram') return;
    const timer = setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [platform]);

  // Spinner only while methods are actually loading. Once the query has resolved without
  // this method, the redirect effect above navigates away (so we render nothing here rather
  // than spinning forever on a cold cache).
  if (!method) {
    if (!isMethodsLoading) {
      return null;
    }
    return (
      <SkeletonGroup className="space-y-3">
        <Skeleton variant="card" count={3} className="h-16" />
      </SkeletonGroup>
    );
  }

  const hasOptions = method.options && method.options.length > 0;
  // With a saved method the hosted page is the only alternative. Without one, plain
  // card/SBP stay as before and linking is offered separately: only link_method
  // forces YooKassa to save the method (SBP can be linked no other way).
  const linkOptions = isYooKassa
    ? (method.options ?? []).filter((option) => option.id === 'link_method')
    : [];
  const hasSavedChoice = Boolean(canLink && (pickedCard || missingCard));
  const orderedOptions = hasSavedChoice
    ? linkOptions
    : [
        ...sortOptionsWithSbpFirst(method.options).filter(
          (option) => !isYooKassa || option.id !== 'link_method',
        ),
        ...linkOptions,
      ];
  const selectedOptionMinimum =
    method.options?.find(
      (option) =>
        option.id ===
        (usingSavedCard && pickedCard
          ? savedMethodChannel(pickedCard.method_type)
          : checkoutOption),
    )?.min_amount_kopeks ?? 0;
  const minRubles = Math.max(method.min_amount_kopeks, selectedOptionMinimum) / 100;
  const maxRubles = method.max_amount_kopeks / 100;
  const methodKey = method.id.toLowerCase().replace(/-/g, '_');
  const isStarsMethod = methodKey.includes('stars');
  const methodName =
    method.name || t(`balance.paymentMethods.${methodKey}.name`, { defaultValue: '' });

  const handleSubmit = (hosted = false) => {
    if (isPending || (supportsSaved && loadingCards) || (missingCard && !hosted)) return;
    setError(null);
    setPaymentUrl(null);
    setQrPayload(null);
    inputRef.current?.blur();
    if (needsPaymentPhone && !isValidPaymentPhone(paymentPhone)) {
      setError(t('balance.paymentPhoneInvalid'));
      return;
    }
    if (
      method.id === 'antilopay' &&
      (!customerEmail.trim() || !emailRef.current?.checkValidity())
    ) {
      setError(t('balance.paymentEmailInvalid'));
      emailRef.current?.focus();
      return;
    }

    if (!checkRateLimit(RATE_LIMIT_KEYS.PAYMENT, 3, 30000)) {
      setError(
        t('balance.errors.rateLimit', { seconds: getRateLimitResetTime(RATE_LIMIT_KEYS.PAYMENT) }),
      );
      return;
    }
    if (hasOptions && !usingSavedCard && !checkoutOption) {
      setError(t('balance.errors.selectMethod'));
      return;
    }
    const amountCurrency = parseFloat(amount);
    if (isNaN(amountCurrency) || amountCurrency <= 0) {
      setError(t('balance.errors.enterAmount'));
      return;
    }
    const amountRubles = convertToRub(amountCurrency);

    // Resolve the canonical RUB amount. Prefer an exact source — an unedited prefill or a
    // quick-amount chip — over the display value, whose FX round-trip rounding (e.g. 150₽ at
    // rate 90.66 → "1.65" USD → back to 149.59₽) could push a min selection just below the
    // allowed minimum and block the top-up. quickRub is cleared on any manual edit, so a
    // non-null value means the field still holds that chip's exact amount.
    const userEditedAmount = amount.trim() !== initialDisplayAmount.trim();
    const usingPrefill = !userEditedAmount && !!initialAmountRubles && initialAmountRubles > 0;
    const usingQuick = quickRub !== null;

    let canonicalRubles = amountRubles;
    if (usingPrefill) {
      canonicalRubles = initialAmountRubles as number;
    } else if (usingQuick && quickRub !== null) {
      canonicalRubles = quickRub;
    } else if (targetCurrency !== 'RUB') {
      // Hand-typed non-RUB amount: snap up to the minimum when it lands within one
      // display-currency rounding step below it, so typing the advertised (rounded)
      // minimum isn't rejected by FX rounding.
      const decimals = targetCurrency === 'IRR' ? 0 : 2;
      const roundingStep = convertToRub(10 ** -decimals);
      if (canonicalRubles < minRubles && canonicalRubles >= minRubles - roundingStep) {
        canonicalRubles = minRubles;
      }
    }

    if (canonicalRubles < minRubles || canonicalRubles > maxRubles) {
      setError(t('balance.errors.amountRange', { min: minRubles, max: maxRubles }));
      return;
    }

    // Round exact sources; ceil genuine fractional kopeks for hand-typed FX amounts.
    // Remove only floating-point noise at this magnitude (e.g. 6407.000000000001).
    const kopeks = canonicalRubles * 100;
    const amountKopeks =
      targetCurrency === 'RUB' || usingPrefill || usingQuick
        ? Math.round(kopeks)
        : Math.ceil(kopeks - Number.EPSILON * Math.abs(kopeks));
    if (isStarsMethod) {
      starsPaymentMutation.mutate(amountKopeks);
    } else {
      topUpMutation.mutate({ amountKopeks, hosted });
    }
  };

  const quickAmounts = (
    method.quick_amounts != null
      ? method.quick_amounts.map((kopeks) => kopeks / 100)
      : [100, 300, 500, 1000]
  ).filter((a) => a >= minRubles && a <= maxRubles);
  const currencyDecimals = targetCurrency === 'IRR' || targetCurrency === 'RUB' ? 0 : 2;
  const getQuickValue = (rub: number) =>
    targetCurrency === 'IRR'
      ? Math.round(convertAmount(rub)).toString()
      : convertAmount(rub).toFixed(currencyDecimals);
  const isPending = topUpMutation.isPending || starsPaymentMutation.isPending;
  const submitDisabled = Boolean(
    isPending ||
      (supportsSaved && loadingCards) ||
      missingCard ||
      !amount ||
      parseFloat(amount) <= 0,
  );

  const handleOpenPayment = () => {
    if (!paymentUrl) return;
    if (paymentUrl.includes('t.me/')) {
      openTelegramLink(paymentUrl);
    } else {
      openLink(paymentUrl);
    }
  };

  const handleCopyUrl = async () => {
    if (!paymentUrl) return;
    try {
      await copyToClipboard(paymentUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard write failed silently
    }
  };

  return (
    <motion.div
      className="mx-auto max-w-lg space-y-5"
      variants={staggerContainer}
      initial="initial"
      animate="animate"
    >
      {/* Header icon and method */}
      <motion.div variants={staggerItem} className="flex items-center gap-4 pb-1">
        <div
          className={`flex h-14 w-14 items-center justify-center rounded-2xl ${
            isStarsMethod
              ? 'bg-gradient-to-br from-yellow-500/20 to-orange-500/20 text-yellow-400'
              : 'bg-gradient-to-br from-accent-500/20 to-accent-600/20 text-accent-400'
          }`}
        >
          <div className="flex h-7 w-7 items-center justify-center">{getMethodIcon(method.id)}</div>
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-bold text-dark-100">{methodName}</h3>
          <p className="text-sm text-dark-400">
            {formatAmount(minRubles, 0)} – {formatAmount(maxRubles, 0)}
            {'\u00A0'}
            {currencySymbol}
          </p>
        </div>
      </motion.div>

      {/* Payment options (if any) */}
      {hasOptions && (!supportsSaved || !loadingCards) && (
        <motion.div variants={staggerItem} className="space-y-2">
          <label className="text-sm font-medium text-dark-400">{t('balance.paymentMethod')}</label>
          {supportsSaved && loadingCards ? (
            <Skeleton className="h-12 rounded-xl" />
          ) : (
            pickedCard && (
              <SavedCardPicker
                cards={cards}
                card={pickedCard}
                active={usingSavedCard}
                disabled={isPending}
                onSelect={(id) => {
                  setPickedCardId(id);
                  setUseExternalOption(false);
                  setError(null);
                }}
              />
            )
          )}
          <div className="grid grid-cols-2 gap-2">
            {orderedOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={isPending}
                aria-pressed={!usingSavedCard && !missingCard && checkoutOption === opt.id}
                onClick={() => {
                  if (isYooKassa) setUseExternalOption(true);
                  if (opt.id === 'link_method') {
                    if (Number(amount) > 0) handleSubmit(true);
                    else inputRef.current?.focus();
                    return;
                  }
                  setSelectedOption(opt.id);
                }}
                className={`${isYooKassa && opt.id === 'link_method' ? 'col-span-2' : ''} relative rounded-xl px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                  !usingSavedCard && !missingCard && checkoutOption === opt.id
                    ? 'border border-transparent bg-accent-500/15 text-accent-400 ring-2 ring-accent-500/40'
                    : 'border border-dark-700/50 bg-dark-800/70 text-dark-300 hover:bg-dark-700/70'
                }`}
              >
                {isYooKassa && opt.id === 'sbp' ? (
                  <span className="inline-flex items-center gap-2">
                    <img alt="" className="h-5 w-5" src="/payment-icons/sbp.svg" />
                    {t('balance.sbpLabel')}
                  </span>
                ) : isYooKassa && opt.id === 'card' ? (
                  <span className="inline-flex items-center gap-2">
                    <CardIcon className="h-5 w-5" />
                    {t('balance.savedCards.card')}
                  </span>
                ) : isYooKassa && opt.id === 'link_method' ? (
                  t(hasSavedChoice ? 'balance.otherPaymentMethod' : 'balance.payAndLinkMethod')
                ) : (
                  opt.name
                )}
                {!usingSavedCard && !missingCard && checkoutOption === opt.id && (
                  <span className="absolute right-1.5 top-1.5">
                    <span className="block h-2 w-2 rounded-full bg-accent-500" />
                  </span>
                )}
              </button>
            ))}
          </div>
        </motion.div>
      )}

      {needsPaymentPhone && <PaymentPhoneInput value={paymentPhone} onChange={setPaymentPhone} />}

      {method.id === 'antilopay' && (
        <motion.div variants={staggerItem} className="space-y-2">
          <label htmlFor="payment-email" className="text-sm font-medium text-dark-400">
            {t('balance.paymentEmail')}
          </label>
          <input
            ref={emailRef}
            id="payment-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            maxLength={254}
            value={customerEmail}
            onChange={(event) => {
              setPaymentEmail(event.target.value);
              setError(null);
            }}
            aria-describedby="payment-email-help"
            className="input w-full"
          />
          <p id="payment-email-help" className="text-sm text-dark-400">
            {t('balance.paymentEmailHelp')}
          </p>
        </motion.div>
      )}

      {/* Amount input + Submit button - inline */}
      <motion.div variants={staggerItem} className="space-y-2">
        <label htmlFor="top-up-amount" className="text-sm font-medium text-dark-400">
          {t(isYooKassa ? 'balance.topUpResult.topUpAmount' : 'balance.enterAmount')}
        </label>
        <div className={isYooKassa ? 'flex flex-col gap-3' : 'flex gap-2'}>
          <div
            className={`relative flex-1 rounded-2xl transition-all duration-200 ${
              isInputFocused
                ? 'border border-transparent bg-dark-800 ring-2 ring-accent-500/50'
                : 'border border-dark-700/50 bg-dark-800/70'
            }`}
          >
            <input
              id="top-up-amount"
              ref={inputRef}
              type="number"
              inputMode="decimal"
              enterKeyHint="done"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setQuickRub(null);
              }}
              onFocus={() => setIsInputFocused(true)}
              onBlur={() => setIsInputFocused(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="0"
              className="h-14 w-full bg-transparent px-4 pr-12 text-xl font-bold text-dark-100 placeholder:text-dark-600 focus:outline-none"
              autoComplete="off"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-base font-semibold text-dark-500">
              {currencySymbol}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={submitDisabled}
            className={`flex h-14 shrink-0 items-center justify-center gap-2 overflow-hidden rounded-2xl px-6 text-base font-bold transition-colors duration-200 ${
              submitDisabled
                ? 'cursor-not-allowed bg-dark-700 text-dark-500'
                : isStarsMethod
                  ? 'bg-gradient-to-r from-yellow-500 to-orange-500 text-white shadow-lg shadow-yellow-500/25 hover:from-yellow-400 hover:to-orange-400 active:from-yellow-600 active:to-orange-600'
                  : 'bg-accent-500 text-on-accent shadow-lg shadow-accent-500/25 transition-colors hover:bg-accent-400 active:bg-accent-600'
            }`}
          >
            {isPending ? (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            ) : (
              <>
                {!isYooKassa && <SparklesIcon className="h-4 w-4" />}
                <span>
                  {isYooKassa && Number(amount) > 0
                    ? t('balance.topUpByAmount', {
                        amount: Number(amount).toLocaleString(i18n.language),
                        currency: currencySymbol,
                      })
                    : t('balance.topUp')}
                </span>
              </>
            )}
          </button>
        </div>
      </motion.div>

      {/* Quick amount buttons */}
      {quickAmounts.length > 0 && (
        <motion.div variants={staggerItem} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {quickAmounts.map((a) => {
            const val = getQuickValue(a);
            const isSelected = amount === val;
            return (
              <BentoCard
                key={a}
                as="button"
                type="button"
                onClick={() => {
                  setAmount(val);
                  setQuickRub(a);
                  inputRef.current?.blur();
                  if (needsPaymentPhone && !isValidPaymentPhone(paymentPhone)) {
                    setError(t('balance.paymentPhoneInvalid'));
                    return;
                  }
                  if (
                    method.id === 'antilopay' &&
                    (!customerEmail.trim() || !emailRef.current?.checkValidity())
                  ) {
                    setError(t('balance.paymentEmailInvalid'));
                    emailRef.current?.focus();
                    return;
                  }
                }}
                hover
                glow={isSelected}
                className={`flex flex-col items-center justify-center px-2 py-3 ${
                  isSelected ? 'border-accent-500/50 bg-accent-500/10' : ''
                }`}
              >
                <span
                  className={`text-base font-bold ${isSelected ? 'text-accent-400' : 'text-dark-200'}`}
                >
                  {formatAmount(a, 0)}
                </span>
                <span
                  className={`mt-0.5 text-xs ${isSelected ? 'text-accent-400' : 'text-dark-500'}`}
                >
                  {currencySymbol}
                </span>
              </BentoCard>
            );
          })}
        </motion.div>
      )}

      {/* Error message */}
      {error && (
        <motion.div
          variants={staggerItem}
          className="flex items-center gap-2 rounded-xl border border-error-500/20 bg-error-500/10 p-3"
        >
          <ExclamationIcon className="h-5 w-5 shrink-0 text-error-400" />
          <span className="text-sm text-error-400">{error}</span>
        </motion.div>
      )}

      {/* Payment link display - shown when URL is received */}
      {paymentUrl && (
        <motion.div
          variants={staggerItem}
          className="space-y-3 rounded-2xl border border-success-500/20 bg-success-500/10 p-4"
        >
          <div className="flex items-center gap-2 text-success-400">
            <CheckIcon className="h-5 w-5" />
            <span className="font-semibold">{t('balance.paymentReady')}</span>
          </div>

          {qrPayload ? (
            <div className="flex flex-col items-center gap-2">
              <div className="rounded-xl bg-white p-3" data-testid="topup-qr">
                <QRCodeSVG value={qrPayload} size={192} level="M" includeMargin={false} />
              </div>
              <p className="text-center text-sm text-dark-400">
                {t(
                  'balance.scanQrToPay',
                  'Отсканируйте QR-код в приложении банка или откройте оплату',
                )}
              </p>
            </div>
          ) : (
            <p className="text-sm text-dark-400">{t('balance.clickToOpenPayment')}</p>
          )}

          <button
            type="button"
            onClick={handleOpenPayment}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-success-500 font-bold text-white transition-colors hover:bg-success-400 active:bg-success-600"
          >
            <ExternalLinkIcon />
            <span>{t('balance.openPaymentPage')}</span>
          </button>

          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 rounded-lg border border-dark-700/50 bg-dark-800/70 px-3 py-2">
              <p className="truncate text-xs text-dark-500">{paymentUrl}</p>
            </div>
            <button
              type="button"
              onClick={handleCopyUrl}
              className={`shrink-0 rounded-lg p-2.5 transition-colors ${
                copied
                  ? 'bg-success-500/20 text-success-400'
                  : 'bg-dark-800/70 text-dark-400 hover:bg-dark-700 hover:text-dark-200'
              }`}
              title={t('common.copy')}
            >
              {copied ? <CheckIcon className="h-5 w-5" /> : <CopyIcon className="h-5 w-5" />}
            </button>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
