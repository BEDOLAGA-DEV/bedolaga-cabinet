import { Fragment } from 'react';
import { legalHref, useLegalLinks, type LegalLinkDoc } from '../api/legalLinks';

// Наш файл, не upstream: список документов живёт только здесь,
// страницы входа и профиля лишь вставляют компонент.

const LANDING = 'https://berlin-connection.ru';

interface LinkItem {
  label: string;
  /** Документ из «Системных страниц» — адрес берётся из настроек админки. */
  doc?: LegalLinkDoc;
  /** Постоянный адрес для ссылок, которых нет в «Системных страницах». */
  href?: string;
}

const DOCUMENTS: LinkItem[] = [
  { label: 'Публичная оферта', doc: 'public_offer' },
  { label: 'Политика конфиденциальности', doc: 'privacy_policy' },
  { label: 'Согласие на обработку ПДн', href: `${LANDING}/docs/#soglasie` },
  { label: 'Условия автоплатежей', doc: 'recurrent_payments' },
  { label: 'Контакты и реквизиты', href: `${LANDING}/docs/#contacts` },
];

const SERVICE: LinkItem[] = [
  { label: 'Новости', href: 'https://t.me/berlinconnection_news' },
  { label: 'Сайт', href: `${LANDING}/` },
  { label: 'Поддержка', href: 'https://t.me/berlinazure' },
];

function LinkRow({
  items,
  size,
  className = '',
}: {
  items: LinkItem[];
  size: 'xs' | 'sm';
  className?: string;
}) {
  const { links } = useLegalLinks();
  const text = size === 'xs' ? 'text-xs' : 'text-sm';
  const dot = size === 'xs' ? 'text-xs text-dark-600' : 'text-dark-700';

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      {items.map((item, i) => (
        <Fragment key={item.label}>
          {i > 0 && (
            <span className={dot} aria-hidden="true">
              ·
            </span>
          )}
          <a
            href={(item.doc ? legalHref(links, item.doc) : item.href) ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            className={`${text} text-dark-400 transition-colors hover:text-dark-200`}
          >
            {item.label}
          </a>
        </Fragment>
      ))}
    </div>
  );
}

/** Ссылки на документы — карточка «Документы» в профиле. */
export function LegalDocumentLinks({ className = '' }: { className?: string }) {
  return <LinkRow items={DOCUMENTS} size="sm" className={`gap-y-2 ${className}`} />;
}

/**
 * Подвал страницы входа: новости, сайт, поддержка и документы.
 * Документы прячутся переключателем «Юридический футер» в «Брендинге».
 */
export function LoginFooter({ showDocuments }: { showDocuments: boolean }) {
  return (
    <footer className="relative w-full max-w-md space-y-2 pb-6 pt-2 text-center">
      <LinkRow items={SERVICE} size="xs" className="justify-center" />
      {showDocuments && <LinkRow items={DOCUMENTS} size="xs" className="justify-center" />}
    </footer>
  );
}
