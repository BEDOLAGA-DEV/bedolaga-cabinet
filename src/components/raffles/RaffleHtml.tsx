import { useMemo } from 'react';
import DOMPurify from 'dompurify';
import { cn } from '@/lib/utils';

// Тот же набор тегов, что пропускает санитайзер бэкенда (description/rules/consent).
const CONFIG = {
  ALLOWED_TAGS: [
    'p',
    'br',
    'b',
    'strong',
    'i',
    'em',
    'u',
    's',
    'a',
    'ul',
    'ol',
    'li',
    'h2',
    'h3',
    'h4',
    'blockquote',
    'code',
    'pre',
    'span',
    'hr',
  ],
  ALLOWED_ATTR: ['href', 'target', 'rel'],
  ALLOW_DATA_ATTR: false,
};

const purify = DOMPurify(window);
purify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

/** HTML розыгрыша: бэкенд санитизирует на входе, кабинет — ещё раз перед выводом. */
export function RaffleHtml({ html, className }: { html: string | null; className?: string }) {
  const clean = useMemo(() => (html ? purify.sanitize(html, CONFIG) : ''), [html]);
  if (!clean) return null;
  return (
    <div
      className={cn(
        'prose-sm max-w-none space-y-2 text-sm leading-relaxed text-dark-200 [&_a]:text-accent-400 [&_a]:underline [&_li]:ms-5 [&_ol]:list-decimal [&_ul]:list-disc',
        className,
      )}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized with DOMPurify above
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}
