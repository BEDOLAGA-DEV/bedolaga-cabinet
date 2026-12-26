// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TicketStatus, UserTicket } from '@/api/raffles';
import { TicketRow } from './RaffleTickets';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && 'number' in opts ? `${key}:${opts.number}` : key,
    i18n: { language: 'ru' },
  }),
}));

function ticket(patch: Partial<UserTicket>): UserTicket {
  return {
    public_code: 'K7QM-2XAB',
    live_number: null,
    issued_at: '2026-12-05T10:00:00Z',
    expires_at: '2027-01-01T18:00:00Z',
    carry_over: false,
    status: 'active',
    ...patch,
  };
}

describe('строка билета в «Мои билеты»', () => {
  afterEach(() => cleanup());

  it.each<[TicketStatus, string]>([
    ['active', 'raffle.ticketStatus.active'],
    ['pending_profile', 'raffle.ticketStatus.pending_profile'],
    ['won', 'raffle.ticketStatus.won'],
    ['burned', 'raffle.ticketStatus.burned'],
    ['annulled', 'raffle.ticketStatus.annulled'],
  ])('статус %s подписан своим переводом', (status, label) => {
    const { container } = render(<TicketRow ticket={ticket({ status })} />);
    const badge = container.querySelector(`[data-status="${status}"]`);
    expect(badge?.textContent).toBe(label);
  });

  it('до заморозки — «номер будет присвоен» и публичный код', () => {
    render(<TicketRow ticket={ticket({})} />);
    expect(screen.getByText('raffle.tickets.numberLater')).toBeTruthy();
    expect(screen.getByText('K7QM-2XAB')).toBeTruthy();
  });

  it('после заморозки — эфирный номер', () => {
    render(<TicketRow ticket={ticket({ live_number: 42 })} />);
    expect(screen.getByText('raffle.tickets.number:42')).toBeTruthy();
    expect(screen.queryByText('raffle.tickets.numberLater')).toBeNull();
  });

  it.each<TicketStatus>(['annulled', 'burned', 'won'])(
    'билет %s без номера номер уже не обещает',
    (status) => {
      render(<TicketRow ticket={ticket({ status })} />);
      expect(screen.queryByText('raffle.tickets.numberLater')).toBeNull();
      expect(screen.getByText('K7QM-2XAB')).toBeTruthy();
    },
  );

  it('перенос в следующий розыгрыш отмечен', () => {
    render(<TicketRow ticket={ticket({ carry_over: true })} />);
    expect(screen.getByText('raffle.tickets.carryOver')).toBeTruthy();
  });
});
