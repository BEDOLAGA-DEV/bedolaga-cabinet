import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon, CopyIcon } from '@/components/icons';
import type { RemnawaveButtonClient, LocalizedText } from '@/types';
import { copyToClipboard } from '@/utils/clipboard';
import { collapseDoubledCryptPrefix, hasTemplates, resolveTemplate } from '@/utils/templateEngine';
import { blockButtonClass, mainButtonClass, quietRowClass } from './buttonStyles';

// eslint-disable-next-line no-script-url
const dangerousSchemes = ['javascript:', 'data:', 'vbscript:', 'file:'];

function isValidDeepLink(url: string | undefined): boolean {
  if (!url) return false;
  const lowerUrl = url.toLowerCase().trim();
  if (dangerousSchemes.some((s) => lowerUrl.startsWith(s))) return false;
  return lowerUrl.includes('://');
}

function isValidExternalUrl(url: string | undefined): boolean {
  if (!url) return false;
  const lowerUrl = url.toLowerCase().trim();
  if (dangerousSchemes.some((s) => lowerUrl.startsWith(s))) return false;
  return lowerUrl.startsWith('http://') || lowerUrl.startsWith('https://');
}

interface BlockButtonsProps {
  buttons: RemnawaveButtonClient[] | undefined;
  variant: 'light' | 'subtle';
  isLight?: boolean;
  subscriptionUrl: string | null;
  hideLink?: boolean;
  deepLink?: string | null;
  username?: string;
  getLocalizedText: (text: LocalizedText | undefined) => string;
  getBaseTranslation: (key: string, i18nKey: string) => string;
  getSvgHtml: (key: string | undefined) => string;
  onOpenDeepLink: (url: string) => void;
}

export function BlockButtons({
  buttons,
  variant,
  isLight,
  subscriptionUrl,
  hideLink,
  deepLink,
  username,
  getLocalizedText,
  getBaseTranslation,
  getSvgHtml,
  onOpenDeepLink,
}: BlockButtonsProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async (url: string) => {
    await copyToClipboard(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, []);

  if (!buttons || buttons.length === 0) return null;

  const baseClass = blockButtonClass(variant, isLight);

  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {buttons.map((btn, idx) => {
        const btnText = getLocalizedText(btn.text);
        const btnSvg = getSvgHtml(btn.svgIconKey);
        const btnIcon = btnSvg ? (
          <div
            className="h-4 w-4 shrink-0 [&>svg]:h-full [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: btnSvg }}
          />
        ) : null;

        if (btn.type === 'subscriptionLink') {
          const raw = btn.resolvedUrl || btn.url || btn.link || deepLink || subscriptionUrl;
          // The backend resolves {{HAPP_CRYPT*_LINK}} only when a crypto link is
          // stored in the DB; since Remnawave 2.8.0 removed the encrypt endpoint,
          // new users can get the raw template here. Resolve it client-side (the
          // panel's own subpage does the same) instead of dropping the button.
          const resolved =
            raw && subscriptionUrl && hasTemplates(raw)
              ? resolveTemplate(raw, { subscriptionUrl, username })
              : raw;
          const url = resolved ? collapseDoubledCryptPrefix(resolved) : resolved;
          if (!url || hasTemplates(url) || !isValidDeepLink(url)) return null;
          return (
            <button key={idx} onClick={() => onOpenDeepLink(url)} className={mainButtonClass}>
              {btnIcon}
              {btnText || getBaseTranslation('openApp', 'subscription.connection.openLink')}
            </button>
          );
        }

        if (btn.type === 'copyButton') {
          if (hideLink) return null;
          const url = btn.resolvedUrl || subscriptionUrl;
          if (!url) return null;
          return (
            <button
              key={idx}
              onClick={() => handleCopy(url)}
              className={`${quietRowClass} ${copied ? 'is-done' : ''}`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center text-dark-300">
                {copied ? <CheckIcon /> : btnIcon || <CopyIcon />}
              </span>
              <span className="min-w-0 truncate">
                {copied
                  ? t('subscription.connection.copied')
                  : btnText || getBaseTranslation('copyLink', 'subscription.connection.copyLink')}
              </span>
            </button>
          );
        }

        // external
        const href = btn.link || btn.url || '';
        if (!isValidExternalUrl(href)) return null;
        return (
          <a
            key={idx}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={`${baseClass} ${variant === 'light' ? 'min-w-[calc(50%-0.25rem)] max-w-full flex-[1_1_auto] text-center' : ''}`}
          >
            {btnIcon}
            <span>{btnText}</span>
          </a>
        );
      })}
    </div>
  );
}
