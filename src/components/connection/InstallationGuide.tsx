import { useState, useMemo, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import DOMPurify from 'dompurify';
import type {
  AppConfig,
  LocalizedText,
  RemnawaveAppClient,
  RemnawavePlatformData,
  RemnawaveButtonClient,
} from '@/types';
import { useTheme } from '@/hooks/useTheme';
import { CardsBlock, TimelineBlock, AccordionBlock, MinimalBlock, BlockButtons } from './blocks';
import type { BlockRendererProps, RenderBlock } from './blocks';
import TvQuickConnect from './TvQuickConnect';
import { BackIcon, BookOpenIcon, CheckIcon, QrCodeIcon } from '@/components/icons';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';

const platformOrder = ['ios', 'android', 'windows', 'macos', 'linux', 'androidTV', 'appleTV'];

function detectPlatform(): string | null {
  if (typeof window === 'undefined' || !navigator?.userAgent) return null;
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return /tv|television/.test(ua) ? 'androidTV' : 'android';
  if (/macintosh|mac os x/.test(ua)) return 'macos';
  if (/windows/.test(ua)) return 'windows';
  if (/linux/.test(ua)) return 'linux';
  return null;
}

const RENDERERS: Record<string, React.ComponentType<BlockRendererProps>> = {
  cards: CardsBlock,
  timeline: TimelineBlock,
  accordion: AccordionBlock,
  minimal: MinimalBlock,
};

/** TV quick-connect is a Happ-only feature (check.happ.su/sendtv) — show it only
 *  for the Happ app, detected by its happ:// deep-link scheme (name as fallback). */
function isHappApp(app: RemnawaveAppClient | null): boolean {
  if (!app) return false;
  if ((app.deepLink ?? '').toLowerCase().startsWith('happ://')) return true;
  return app.name.toLowerCase().includes('happ');
}

/** Значок приложения из библиотеки иконок подписки; без него — первая буква. */
function AppIcon({ svg, name }: { svg: string; name: string }) {
  return (
    <span
      aria-hidden
      className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-lg font-semibold text-dark-50"
      style={{ background: 'var(--bc-chip)' }}
    >
      {svg ? (
        <span
          className="h-7 w-7 [&>svg]:h-full [&>svg]:w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

interface Props {
  mirrorSelector?: React.ReactNode;
  appConfig: AppConfig;
  onOpenDeepLink: (url: string) => void;
  isTelegramWebApp: boolean;
  onGoBack: () => void;
  onOpenQR?: () => void;
  username?: string;
}

export default function InstallationGuide({
  appConfig,
  mirrorSelector,
  onOpenDeepLink,
  isTelegramWebApp,
  onGoBack,
  onOpenQR,
  username,
}: Props) {
  const { t, i18n } = useTranslation();
  const { isLight } = useTheme();

  const detectedPlatform = useMemo(() => detectPlatform(), []);
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;

  const [activePlatformKey, setActivePlatformKey] = useState<string | null>(null);
  const [selectedAppChoice, setSelectedApp] = useState<RemnawaveAppClient | null>(null);
  const [appsOpen, setAppsOpen] = useState(false);
  const [platformsOpen, setPlatformsOpen] = useState(false);

  const currentApps = activePlatformKey ? appConfig.platforms[activePlatformKey]?.apps : undefined;
  const selectedApp =
    currentApps?.find((app) => app.name === selectedAppChoice?.name) ??
    currentApps?.find((app) => app.featured) ??
    currentApps?.[0] ??
    null;

  const getLocalizedText = useCallback(
    (text: LocalizedText | undefined): string => {
      if (!text) return '';
      const lang = i18n.language || 'en';
      return text[lang] || text['en'] || text['ru'] || Object.values(text)[0] || '';
    },
    [i18n.language],
  );

  const getBaseTranslation = useCallback(
    (key: string, i18nKey: string): string => {
      const bt = appConfig.baseTranslations;
      if (bt && key in bt) {
        const text = getLocalizedText(bt[key as keyof typeof bt] as LocalizedText);
        if (text) return text;
      }
      return t(i18nKey);
    },
    [appConfig.baseTranslations, getLocalizedText, t],
  );

  const getSvgHtml = useCallback(
    (svgKey: string | undefined): string => {
      if (!svgKey || !appConfig.svgLibrary?.[svgKey]) return '';
      const entry = appConfig.svgLibrary[svgKey];
      const raw = typeof entry === 'string' ? entry : entry.svgString;
      if (!raw) return '';
      return DOMPurify.sanitize(raw, { USE_PROFILES: { svg: true, svgFilters: true } });
    },
    [appConfig.svgLibrary],
  );

  const availablePlatforms = useMemo(() => {
    if (!appConfig.platforms) return [];
    const available = platformOrder.filter((key) => {
      const data = appConfig.platforms[key] as RemnawavePlatformData | undefined;
      return data && data.apps && data.apps.length > 0;
    });
    if (detectedPlatform && available.includes(detectedPlatform)) {
      return [detectedPlatform, ...available.filter((p) => p !== detectedPlatform)];
    }
    return available;
  }, [appConfig.platforms, detectedPlatform]);

  useEffect(() => {
    if (selectedApp || !availablePlatforms.length) return;
    const platform = availablePlatforms[0];
    const data = appConfig.platforms[platform] as RemnawavePlatformData | undefined;
    if (!data?.apps?.length) return;
    const app = data.apps.find((a) => a.featured) || data.apps[0];
    if (app) {
      setSelectedApp(app);
      setActivePlatformKey(platform);
    }
  }, [appConfig.platforms, availablePlatforms, selectedApp]);

  const renderBlockButtons = useCallback(
    (buttons: RemnawaveButtonClient[] | undefined, variant: 'light' | 'subtle') => (
      <BlockButtons
        buttons={buttons}
        variant={variant}
        isLight={isLight}
        subscriptionUrl={appConfig.subscriptionUrl}
        hideLink={appConfig.hideLink}
        deepLink={selectedApp?.deepLink}
        username={username}
        getLocalizedText={getLocalizedText}
        getBaseTranslation={getBaseTranslation}
        getSvgHtml={getSvgHtml}
        onOpenDeepLink={onOpenDeepLink}
      />
    ),
    [
      appConfig.subscriptionUrl,
      appConfig.hideLink,
      selectedApp?.deepLink,
      username,
      isLight,
      getLocalizedText,
      getBaseTranslation,
      getSvgHtml,
      onOpenDeepLink,
    ],
  );

  const userIsOnTv = detectedPlatform === 'androidTV' || detectedPlatform === 'appleTV';
  // Happ's TV quick-connect (check.happ.su/sendtv) is ONE API serving BOTH
  // Android TV and Apple TV — show the widget on either.
  const selectedPlatform = activePlatformKey || availablePlatforms[0];
  const isTvLayout =
    (selectedPlatform === 'androidTV' || selectedPlatform === 'appleTV') && !userIsOnTv;

  const currentPlatformKey = activePlatformKey || availablePlatforms[0];
  const currentPlatformData = currentPlatformKey
    ? (appConfig.platforms[currentPlatformKey] as RemnawavePlatformData | undefined)
    : undefined;
  const currentPlatformApps = currentPlatformData?.apps || [];

  // Platform display name
  const getPlatformDisplayName = useCallback(
    (key: string): string => {
      const data = appConfig.platforms[key] as RemnawavePlatformData | undefined;
      if (data?.displayName) {
        const name = getLocalizedText(data.displayName);
        if (name) return name;
      }
      if (appConfig.platformNames?.[key]) {
        return getLocalizedText(appConfig.platformNames[key]);
      }
      const fallback: Record<string, string> = {
        ios: 'iOS',
        android: 'Android',
        windows: 'Windows',
        macos: 'macOS',
        linux: 'Linux',
        androidTV: 'Android TV',
        appleTV: 'Apple TV',
      };
      return fallback[key] || key;
    },
    [appConfig.platforms, appConfig.platformNames, getLocalizedText],
  );

  const choosePlatform = (newPlatform: string) => {
    setActivePlatformKey(newPlatform);
    setAppsOpen(false);
    setPlatformsOpen(false);
    const data = appConfig.platforms[newPlatform] as RemnawavePlatformData | undefined;
    if (data?.apps?.length) {
      // На каждой платформе — её рекомендованное приложение (иначе первое):
      // перенос выбора по имени терял рекомендацию при возврате на платформу.
      const app = data.apps.find((a) => a.featured) || data.apps[0];
      if (app) setSelectedApp(app);
    }
  };

  // Block renderer
  const blockType = appConfig.uiConfig?.installationGuidesBlockType || 'cards';
  const Renderer = RENDERERS[blockType] || CardsBlock;

  // For the Happ TV app (Android TV / Apple TV), inject the TV connect widget as
  // customNode so it renders THROUGH the active block style (cards/timeline/
  // accordion/minimal) instead of as separate clashing cards that break it.
  const showTvConnect = Boolean(
    selectedApp && isTvLayout && isHappApp(selectedApp) && appConfig.subscriptionUrl,
  );
  let renderBlocks: RenderBlock[] = selectedApp?.blocks ?? [];
  if (selectedApp && showTvConnect && appConfig.subscriptionUrl) {
    // install → add-subscription → connect: attach to the add step (index 1);
    // fall back to the last block for shorter configs.
    const idx = selectedApp.blocks.length >= 3 ? 1 : Math.max(0, selectedApp.blocks.length - 1);
    const widget = <TvQuickConnect subscriptionUrl={appConfig.subscriptionUrl} isLight={isLight} />;
    renderBlocks = selectedApp.blocks.map((b, i) => (i === idx ? { ...b, customNode: widget } : b));
  }

  return (
    <div className="space-y-6 pb-6">
      {/* Шапка: назад, заголовок, зеркало, QR. */}
      <div className="flex flex-wrap items-center gap-3">
        {!isTelegramWebApp && (
          <button
            onClick={onGoBack}
            aria-label={t('common.back', 'Back')}
            className="bc-back flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-dark-700 bg-dark-800 transition-colors hover:border-dark-600"
          >
            <BackIcon className="h-5 w-5" />
          </button>
        )}
        <h2 className="min-w-0 flex-1 text-xl font-semibold text-dark-50">
          {getBaseTranslation('installationGuideHeader', 'subscription.connection.title')}
        </h2>
        {mirrorSelector}
        {appConfig.subscriptionUrl && onOpenQR && (
          <button
            onClick={() => onOpenQR()}
            aria-label={t('subscription.connection.openQr', 'Open QR code')}
            className="bc-back flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-dark-700 bg-dark-800 text-dark-200 transition-colors hover:border-dark-600"
          >
            <QrCodeIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Платформа и приложение — одна группа. */}
      <div className="space-y-2.5">
        {/* Платформа: карточка текущей, «Сменить» открывает лист с выбором. */}
        {currentPlatformKey && (
          <div className="bc-tariff-list">
            <div className="flex items-center gap-3 p-3.5 sm:p-4">
              <AppIcon
                svg={getSvgHtml(currentPlatformData?.svgIconKey)}
                name={getPlatformDisplayName(currentPlatformKey)}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-semibold text-dark-50">
                  {getPlatformDisplayName(currentPlatformKey)}
                </div>
                {currentPlatformKey === detectedPlatform && (
                  <div className="mt-0.5 text-xs font-medium text-accent-400">
                    {t('subscription.connection.thisDevice')}
                  </div>
                )}
              </div>
              {availablePlatforms.length > 1 && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setPlatformsOpen(true)}
                  className="min-h-9 shrink-0 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-sm font-medium text-dark-100 transition-colors hover:bg-white/10"
                >
                  {t('subscription.connection.change')}
                </button>
              )}
            </div>
          </div>
        )}

        {platformsOpen && (
          <ResponsiveSheet
            isOpen
            onClose={() => setPlatformsOpen(false)}
            title={t('subscription.connection.selectPlatform')}
          >
            <div
              role="radiogroup"
              aria-label={t('subscription.connection.selectPlatform')}
              className="bc-platform-grid gap-2 px-4 pb-6 pt-4 sm:px-5"
            >
              {availablePlatforms.map((p) => {
                const isOn = p === currentPlatformKey;
                const svg = getSvgHtml(
                  (appConfig.platforms[p] as RemnawavePlatformData | undefined)?.svgIconKey,
                );
                return (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={isOn}
                    onClick={() => choosePlatform(p)}
                    className={`bc-platform relative flex min-h-[104px] min-w-0 flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl px-2 py-3 ${isOn ? 'is-on' : ''}`}
                  >
                    {isOn && (
                      <span
                        aria-hidden
                        className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-accent-500 text-white"
                      >
                        <CheckIcon className="h-2.5 w-2.5" />
                      </span>
                    )}
                    <span
                      aria-hidden
                      className="h-7 w-7 [&>svg]:h-full [&>svg]:w-full"
                      dangerouslySetInnerHTML={{ __html: svg }}
                    />
                    <span className="line-clamp-2 w-full break-words text-center text-sm font-medium leading-snug">
                      {getPlatformDisplayName(p)}
                    </span>
                    {p === detectedPlatform && (
                      <span className="-mt-1 line-clamp-2 w-full break-words text-center text-[11px] font-medium leading-tight text-accent-400">
                        {t('subscription.connection.thisDevice')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </ResponsiveSheet>
        )}

        {/* Приложение: карточка выбранного, «Сменить» раскрывает остальные. */}
        {selectedApp && (
          <div className="bc-tariff-list">
            <div className="flex items-center gap-3 p-3.5 sm:p-4">
              <AppIcon svg={getSvgHtml(selectedApp.svgIconKey)} name={selectedApp.name} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-semibold text-dark-50">
                  {selectedApp.name}
                </div>
                {selectedApp.featured && (
                  <div className="mt-0.5 text-xs font-medium text-accent-400">
                    {t('subscription.connection.featured')}
                  </div>
                )}
              </div>
              {currentPlatformApps.length > 1 && (
                <button
                  type="button"
                  aria-expanded={appsOpen}
                  onClick={() => setAppsOpen((v) => !v)}
                  className="min-h-9 shrink-0 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-sm font-medium text-dark-100 transition-colors hover:bg-white/10"
                >
                  {appsOpen ? t('common.close', 'Закрыть') : t('subscription.connection.change')}
                </button>
              )}
            </div>
            {appsOpen && currentPlatformApps.length > 1 && (
              <div role="radiogroup" aria-label={t('subscription.connection.selectApp')}>
                {currentPlatformApps.map((app, idx) => {
                  const isSelected = selectedApp?.name === app.name;
                  return (
                    <button
                      key={app.name + idx}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => {
                        setSelectedApp(app);
                        setAppsOpen(false);
                      }}
                      className={`bc-tariff-row flex w-full items-center gap-3 text-left ${isSelected ? 'is-on' : ''}`}
                    >
                      <span className="bc-radio" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-dark-100">
                        {app.name}
                      </span>
                      {app.featured && (
                        <span className="shrink-0 text-xs text-accent-400">
                          {t('subscription.connection.featured')}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Tutorial button */}
      {appConfig.baseSettings?.isShowTutorialButton && appConfig.baseSettings?.tutorialUrl && (
        <a
          href={appConfig.baseSettings.tutorialUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary w-full justify-center"
        >
          <BookOpenIcon className="h-5 w-5" />
          {getBaseTranslation('tutorial', 'subscription.connection.tutorial')}
        </a>
      )}

      {/* Blocks rendered in the panel's active style. For the Happ Android TV
          app the TV connect widget is injected into a step (customNode), so it
          adapts to that style instead of breaking it. */}
      {selectedApp && (
        <Renderer
          blocks={renderBlocks}
          isMobile={isMobile}
          isLight={isLight}
          getLocalizedText={getLocalizedText}
          getSvgHtml={getSvgHtml}
          renderBlockButtons={renderBlockButtons}
        />
      )}
    </div>
  );
}
