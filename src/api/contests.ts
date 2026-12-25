import apiClient from './client';

/** Contest game slugs as the backend sends them in `game_type` (template slug). */
export const CONTEST_GAME_TYPES = {
  quest: 'quest_buttons',
  locks: 'lock_hack',
  server: 'server_lottery',
  blitz: 'blitz_reaction',
  cipher: 'letter_cipher',
  emoji: 'emoji_guess',
  anagram: 'anagram',
} as const;

export type ContestGameType = (typeof CONTEST_GAME_TYPES)[keyof typeof CONTEST_GAME_TYPES];

export interface ContestInfo {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  /** Raw template value; known values are 'days' | 'balance' | 'custom', older ones may appear. */
  prize_type: string;
  /** Raw template value. Do not parse it: use prize_days / prize_amount_kopeks. */
  prize_value: string;
  /** Days the server would credit, only for prize_type = 'days'; null when it would not pay. */
  prize_days: number | null;
  /** Kopeks the server would credit, only for prize_type = 'balance'; null when it would not pay. */
  prize_amount_kopeks: number | null;
  is_available: boolean;
  already_played: boolean;
}

export interface QuestGameData {
  rows: number;
  cols: number;
  grid_size: number;
}

export interface LocksGameData {
  total: number;
}

export interface ServerGameData {
  flags: string[];
}

export interface BlitzGameData {
  button_text?: string;
}

export interface TextGameData {
  question?: string;
  letters?: string;
  input_type?: string;
}

export type ContestGameData = {
  round_id: number;
  instructions: string;
} & (
  | { game_type: typeof CONTEST_GAME_TYPES.quest; game_data: QuestGameData }
  | { game_type: typeof CONTEST_GAME_TYPES.locks; game_data: LocksGameData }
  | { game_type: typeof CONTEST_GAME_TYPES.server; game_data: ServerGameData }
  | { game_type: typeof CONTEST_GAME_TYPES.blitz; game_data: BlitzGameData }
  | {
      game_type:
        | typeof CONTEST_GAME_TYPES.cipher
        | typeof CONTEST_GAME_TYPES.emoji
        | typeof CONTEST_GAME_TYPES.anagram;
      game_data: TextGameData;
    }
);

export type ContestPrizeError =
  | 'autopay_blocked'
  | 'no_subscription'
  | 'no_user'
  | 'invalid_value'
  | 'unsupported'
  | 'failed';

export interface ContestResult {
  is_winner: boolean;
  message: string;
  prize_type?: string | null;
  prize_value?: string | null;
  /** Days actually credited by this win. */
  prize_days?: number | null;
  /** Kopeks actually credited by this win. */
  prize_amount_kopeks?: number | null;
  /** Set when the win counted but the prize was not credited. */
  prize_error?: ContestPrizeError | null;
}

export interface ContestsCountResponse {
  count: number;
}

export const contestsApi = {
  // Get count of available contests
  getCount: async (): Promise<ContestsCountResponse> => {
    const response = await apiClient.get<ContestsCountResponse>('/cabinet/contests/count');
    return response.data;
  },

  // Get list of available contests
  getContests: async (): Promise<ContestInfo[]> => {
    const response = await apiClient.get<ContestInfo[]>('/cabinet/contests');
    return response.data;
  },

  // Get game data for a specific contest
  getContestGame: async (roundId: number): Promise<ContestGameData> => {
    const response = await apiClient.get<ContestGameData>(`/cabinet/contests/${roundId}`);
    return response.data;
  },

  // Submit answer for a contest. The round comes from the path; the server decides the outcome.
  submitAnswer: async (roundId: number, answer: string): Promise<ContestResult> => {
    const response = await apiClient.post<ContestResult>(`/cabinet/contests/${roundId}/answer`, {
      answer,
    });
    return response.data;
  },
};
