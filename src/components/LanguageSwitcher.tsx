import { useTranslation } from 'react-i18next';
import { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { infoApi } from '@/api/info';
import { CheckIcon, ChevronDownIcon } from '@/components/icons';

export default function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Кэш react-query переживает перемонтирование AppShell при смене роута:
  // локальный useState начинал каждый маунт с пустого списка, и до ответа API
  // компонент рендерил null — переключатель «мигал» при каждой навигации.
  const { data } = useQuery({
    queryKey: ['languages'],
    queryFn: infoApi.getLanguages,
    staleTime: 1000 * 60 * 5,
  });
  const availableLanguages = data?.languages ?? [];

  const currentLang = availableLanguages.find((l) => l.code === i18n.language) ||
    availableLanguages[0] || { code: 'ru', name: 'RU', flag: '🇷🇺' };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const changeLanguage = (code: string) => {
    // i18n.ts subscribes to languageChanged and syncs <html lang> + dir
    // centrally — no need to set documentElement.dir here.
    i18n.changeLanguage(code);
    setIsOpen(false);
  };

  if (availableLanguages.length <= 1) {
    return null;
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="bc-icon-btn flex h-10 w-10 max-h-[44px] max-w-[44px] items-center justify-center gap-1.5 rounded-full border text-sm transition-colors sm:w-auto sm:max-w-none sm:px-3"
        aria-label={t('common.changeLanguage')}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <span className="text-base leading-none sm:text-sm">{currentLang.flag}</span>
        <span className="hidden font-medium sm:inline">{currentLang.code.toUpperCase()}</span>
        <ChevronDownIcon
          className={`hidden h-3.5 w-3.5 opacity-60 transition-transform duration-200 sm:block ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label={t('common.changeLanguage')}
          className="absolute right-0 z-50 mt-2 w-48 origin-top-right animate-fade-in rounded-3xl border border-dark-50/[0.08] bg-dark-900/95 p-1.5 shadow-2xl shadow-black/50 backdrop-blur-xl"
        >
          {availableLanguages.map((lang) => {
            const active = lang.code === i18n.language;
            return (
              <button
                key={lang.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => changeLanguage(lang.code)}
                className={`flex h-11 w-full items-center gap-3 rounded-full px-3.5 text-left text-sm transition-colors ${
                  active
                    ? 'bg-dark-50/[0.08] font-medium text-dark-50'
                    : 'text-dark-300 hover:bg-dark-50/[0.05] hover:text-dark-50'
                }`}
              >
                <span className="text-base leading-none">{lang.flag}</span>
                <span className="min-w-0 flex-1 truncate">{lang.name}</span>
                {active && <CheckIcon className="h-4 w-4 shrink-0 text-accent-400" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
