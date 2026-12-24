/**
 * Связь эфирной вкладки с окном контактов ведущего. Эфирная вкладка сама ПДн
 * не получает и не рисует; окно контактов закрывается по «Скрыть контакты» и
 * при каждом новом поиске.
 */
export type LiveChannelMessage = { type: 'hide' };

export function liveChannelName(raffleId: number): string {
  return `raffle-live-contacts-${raffleId}`;
}

export function openLiveChannel(raffleId: number): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    return new BroadcastChannel(liveChannelName(raffleId));
  } catch {
    return null;
  }
}

export const CONTACTS_WINDOW_NAME = 'raffle-live-contacts';
