import { useRef, useState } from 'react';
import type { SavedCard } from '@/types';
import { SavedMethodIcon, SavedMethodLabel } from './SavedPaymentMethod';
import { CheckIcon, ChevronDownIcon } from './icons';

interface Props {
  cards: SavedCard[];
  card: SavedCard;
  active: boolean;
  disabled: boolean;
  onSelect: (id: number) => void;
}

export function SavedCardPicker({ cards, card, active, disabled, onSelect }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const hasOthers = cards.length > 1;

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <div className="bc-tariff-list">
        <button
          ref={trigger}
          type="button"
          disabled={disabled}
          aria-pressed={active}
          aria-expanded={hasOthers ? open : undefined}
          onClick={() => {
            onSelect(card.id);
            setOpen(hasOthers && !open);
          }}
          className={`bc-tariff-row flex min-h-12 w-full items-center gap-3 text-left ${active ? 'is-on' : ''}`}
        >
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
            style={{ background: 'var(--bc-chip)' }}
          >
            <SavedMethodIcon method={card} />
          </span>
          <span className="min-w-0 flex-1 text-sm font-semibold text-dark-50 [overflow-wrap:anywhere]">
            <SavedMethodLabel method={card} />
          </span>
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
              active ? 'bg-accent-500 text-white' : 'border border-dark-600'
            }`}
            aria-hidden="true"
          >
            {active && <CheckIcon className="h-3 w-3" />}
          </span>
          {hasOthers && (
            <ChevronDownIcon
              className={`h-4 w-4 shrink-0 text-dark-400 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          )}
        </button>
      </div>
      {open && hasOthers && (
        <div className="bc-card absolute inset-x-0 top-full z-20 mt-1.5 max-h-56 overflow-y-auto rounded-3xl border p-1.5 shadow-xl">
          {cards
            .filter((item) => item.id !== card.id)
            .map((item) => (
              <button
                type="button"
                key={item.id}
                disabled={disabled}
                onClick={() => {
                  onSelect(item.id);
                  trigger.current?.focus();
                  setOpen(false);
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium text-dark-100 transition-colors hover:bg-white/[0.06] focus-visible:bg-white/[0.06]"
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                  style={{ background: 'var(--bc-chip)' }}
                >
                  <SavedMethodIcon method={item} />
                </span>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <SavedMethodLabel method={item} />
                </span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
