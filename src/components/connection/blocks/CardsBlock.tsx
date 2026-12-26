import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getColorGradient } from '@/utils/colorParser';
import { ThemeIcon } from './ThemeIcon';
import type { BlockRendererProps } from './types';

/** Длиннее — описание шага сворачивается под «Подробнее» (текст не меняется). */
const LONG_DESCRIPTION = 180;

function StepDescription({ text }: { text: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!text) return null;
  const long = text.length > LONG_DESCRIPTION;
  return (
    <>
      <p
        className={`mt-1 whitespace-pre-line text-sm leading-relaxed text-dark-400 ${
          long && !open ? 'line-clamp-3 sm:line-clamp-none' : ''
        }`}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="mt-1 text-sm font-medium text-accent-400 hover:text-accent-300 sm:hidden"
        >
          {open
            ? t('subscription.connection.showLess', 'Свернуть')
            : t('subscription.connection.showMore', 'Подробнее')}
        </button>
      )}
    </>
  );
}

export function CardsBlock({
  blocks,
  isMobile,
  isLight,
  getLocalizedText,
  getSvgHtml,
  renderBlockButtons,
}: BlockRendererProps) {
  const visibleBlocks = blocks.filter(
    (b) =>
      getLocalizedText(b.title) ||
      getLocalizedText(b.description) ||
      b.buttons?.length ||
      b.customNode,
  );

  if (!visibleBlocks.length) return null;

  return (
    <div className="space-y-2.5">
      {visibleBlocks.map((block, index) => {
        const gradientStyle = getColorGradient(block.svgIconColor || 'cyan', isLight);

        return (
          <div key={index} className="bc-step rounded-3xl p-4 sm:p-5">
            <div className="flex items-start gap-3 sm:gap-4">
              <ThemeIcon
                getSvgHtml={getSvgHtml}
                svgIconKey={block.svgIconKey}
                gradientStyle={gradientStyle}
                isMobile={isMobile}
              />
              <div className="min-w-0 flex-1 pt-1">
                <h3 className="text-[15px] font-semibold text-dark-50">
                  {getLocalizedText(block.title)}
                </h3>
                <StepDescription text={getLocalizedText(block.description)} />
              </div>
            </div>
            {(block.buttons?.length || block.customNode) && (
              <div>
                {renderBlockButtons(block.buttons, 'light')}
                {block.customNode}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
