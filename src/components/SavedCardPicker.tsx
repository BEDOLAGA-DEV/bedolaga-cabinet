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
        className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-accent-400 ${active ? 'border-accent-500/60 bg-accent-500/10' : 'border-dark-700/50 bg-dark-800/70'}`}
      >
        <SavedMethodIcon method={card} />
        <span className="min-w-0 flex-1 text-sm font-semibold text-dark-100 [overflow-wrap:anywhere]">
          <SavedMethodLabel method={card} />
        </span>
        {active && <CheckIcon className="h-4 w-4 shrink-0 text-success-400" />}
        {hasOthers && (
          <ChevronDownIcon
            className={`h-4 w-4 shrink-0 text-dark-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        )}
      </button>
      {open && hasOthers && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-xl border border-dark-700 bg-dark-900 p-1 shadow-xl">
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
                className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left text-sm text-dark-100 hover:bg-dark-700 focus-visible:bg-dark-700"
              >
                <SavedMethodIcon method={item} />
                <SavedMethodLabel method={item} />
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
