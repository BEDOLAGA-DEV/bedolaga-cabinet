import { localizeContestResult } from '../utils/owned-result-message';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  CONTEST_GAME_TYPES,
  contestsApi,
  type ContestInfo,
  type ContestGameData,
  type ContestResult,
  type TextGameData,
} from '../api/contests';
import { AdjustmentsIcon, GamepadIcon, LockIcon, TrophyIcon, XIcon } from '@/components/icons';
import { PageSkeleton, Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/Spinner';
import { useCurrency } from '../hooks/useCurrency';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { classifyContestError, contestPrizeBadge, sanitizeContestAnswer } from '../utils/contests';

type TextGame = ContestGameData & { game_data: TextGameData };

function isTextGame(game: ContestGameData): game is TextGame {
  return (
    game.game_type === CONTEST_GAME_TYPES.cipher ||
    game.game_type === CONTEST_GAME_TYPES.emoji ||
    game.game_type === CONTEST_GAME_TYPES.anagram
  );
}

export default function Contests() {
  const { t } = useTranslation();
  const { formatWithCurrency } = useCurrency();
  const queryClient = useQueryClient();
  const [selectedContest, setSelectedContest] = useState<ContestInfo | null>(null);
  const [gameData, setGameData] = useState<ContestGameData | null>(null);
  const [result, setResult] = useState<ContestResult | null>(null);
  const [gameError, setGameError] = useState<string | null>(null);
  // Only a 503 (nothing saved) keeps the last answer for an explicit resend.
  const [retryAnswer, setRetryAnswer] = useState<string | null>(null);

  const {
    data: contests,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['contests'],
    queryFn: contestsApi.getContests,
  });

  const refreshContests = () => {
    queryClient.invalidateQueries({ queryKey: ['contests'] });
    queryClient.invalidateQueries({ queryKey: ['contests-count'] });
  };

  const handleMutationError = (err: unknown, fallbackKey: string, answer?: string) => {
    setGameError(getLocalizedApiErrorMessage(err, t(fallbackKey), t));
    const kind = classifyContestError(err);
    if (kind === 'finished') {
      // The round cannot be played any more: drop the game and refresh the list.
      setGameData(null);
      setRetryAnswer(null);
      refreshContests();
    } else {
      setRetryAnswer(kind === 'retry' && answer !== undefined ? answer : null);
    }
  };

  const getGameMutation = useMutation({
    mutationFn: contestsApi.getContestGame,
    onSuccess: (data) => {
      setGameData(data);
      setResult(null);
      setGameError(null);
      setRetryAnswer(null);
    },
    onError: (err) => handleMutationError(err, 'contests.gameError'),
  });

  const submitAnswerMutation = useMutation({
    mutationFn: ({ roundId, answer }: { roundId: number; answer: string }) =>
      contestsApi.submitAnswer(roundId, answer),
    onSuccess: (data) => {
      setResult(data);
      setGameError(null);
      setRetryAnswer(null);
      refreshContests();
    },
    onError: (err, variables) => handleMutationError(err, 'contests.answerError', variables.answer),
  });

  const handlePlayContest = async (contest: ContestInfo) => {
    setSelectedContest(contest);
    setGameError(null);
    setRetryAnswer(null);
    getGameMutation.mutate(contest.id);
  };

  const handleSubmitAnswer = (answer: string) => {
    if (gameData) {
      setGameError(null);
      submitAnswerMutation.mutate({ roundId: gameData.round_id, answer });
    }
  };

  const handleCloseGame = () => {
    setSelectedContest(null);
    setGameData(null);
    setResult(null);
    setGameError(null);
    setRetryAnswer(null);
  };

  if (isLoading) {
    return (
      <PageSkeleton leading={1} titleWidth="w-40">
        <Skeleton variant="card" count={3} className="h-32" />
      </PageSkeleton>
    );
  }

  if (error) {
    return (
      <div className="card border-error-500/20 bg-error-500/10">
        <p className="text-error-400">{t('contests.error')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-extrabold tracking-[-0.02em] text-dark-50 sm:text-[28px]">
          {t('contests.title')}
        </h1>
      </div>

      {/* Game Modal */}
      {selectedContest && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-dark-950/70 p-4 backdrop-blur-sm">
          <div
            className="bento-card max-h-[80vh] w-full max-w-lg overflow-y-auto bg-dark-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-bold">{selectedContest.name}</h2>
              <button onClick={handleCloseGame} className="text-dark-400 hover:text-dark-200">
                <XIcon className="h-6 w-6" />
              </button>
            </div>

            {getGameMutation.isPending && (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            )}

            {result && (
              <div
                className={`mb-4 rounded-lg p-4 ${result.is_winner && !result.prize_error ? 'bg-success-500/20 text-success-400' : result.is_winner ? 'bg-warning-500/20 text-warning-400' : 'bg-error-500/20 text-error-400'}`}
              >
                <p className="font-medium">{localizeContestResult(result, t)}</p>
              </div>
            )}

            {gameError && !result && (
              <div role="alert" className="mb-4 rounded-lg bg-error-500/20 p-4 text-error-400">
                <p className="font-medium">{gameError}</p>
                {retryAnswer !== null && gameData && (
                  <button
                    type="button"
                    onClick={() => handleSubmitAnswer(retryAnswer)}
                    disabled={submitAnswerMutation.isPending}
                    className="btn-secondary mt-3 w-full"
                  >
                    {t('contests.sendAgain')}
                  </button>
                )}
              </div>
            )}

            {gameData && !result && (
              <div className="space-y-4">
                <p className="text-dark-300">{gameData.instructions}</p>

                {/* Render game based on type */}
                {gameData.game_type === CONTEST_GAME_TYPES.quest && (
                  <div
                    className="grid gap-2"
                    style={{
                      gridTemplateColumns: `repeat(${Math.max(1, gameData.game_data.cols || 3)}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from({ length: gameData.game_data.grid_size || 9 }).map((_, i) => (
                      <button
                        key={i}
                        onClick={() => handleSubmitAnswer(String(i))}
                        disabled={submitAnswerMutation.isPending}
                        className="flex aspect-square items-center justify-center rounded-lg bg-dark-700 text-2xl transition-colors hover:bg-dark-600"
                      >
                        <AdjustmentsIcon className="h-6 w-6 text-dark-300" />
                      </button>
                    ))}
                  </div>
                )}

                {gameData.game_type === CONTEST_GAME_TYPES.locks && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {Array.from({ length: gameData.game_data.total || 9 }).map((_, i) => (
                      <button
                        key={i}
                        onClick={() => handleSubmitAnswer(String(i))}
                        disabled={submitAnswerMutation.isPending}
                        className="flex aspect-square items-center justify-center rounded-lg bg-dark-700 text-2xl transition-colors hover:bg-dark-600"
                      >
                        <LockIcon className="h-6 w-6 text-dark-300" />
                      </button>
                    ))}
                  </div>
                )}

                {gameData.game_type === CONTEST_GAME_TYPES.server && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {gameData.game_data.flags?.map((flag, i) => (
                      <button
                        key={i}
                        onClick={() => handleSubmitAnswer(flag)}
                        disabled={submitAnswerMutation.isPending}
                        className="rounded-lg bg-dark-700 p-3 text-2xl transition-colors hover:bg-dark-600"
                      >
                        {flag}
                      </button>
                    ))}
                  </div>
                )}

                {gameData.game_type === CONTEST_GAME_TYPES.blitz && (
                  <button
                    onClick={() => handleSubmitAnswer('blitz')}
                    disabled={submitAnswerMutation.isPending}
                    className="w-full rounded-lg bg-accent-500 py-4 text-lg font-bold text-on-accent transition-colors hover:bg-accent-600"
                  >
                    {gameData.game_data.button_text || t('contests.imHere')}
                  </button>
                )}

                {isTextGame(gameData) && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const input = e.currentTarget.elements.namedItem(
                        'answer',
                      ) as HTMLInputElement;
                      const answer = sanitizeContestAnswer(input.value);
                      if (answer) handleSubmitAnswer(answer);
                    }}
                    className="space-y-3"
                  >
                    <div className="rounded-lg bg-dark-700 p-4 text-center font-mono text-2xl">
                      {gameData.game_data.question || gameData.game_data.letters}
                    </div>
                    <input
                      name="answer"
                      type="text"
                      maxLength={256}
                      placeholder={t('contests.enterAnswer')}
                      className="w-full rounded-lg border border-dark-600 bg-dark-700 px-4 py-3 focus:border-accent-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={submitAnswerMutation.isPending}
                      className="btn-primary w-full"
                    >
                      {t('contests.submit')}
                    </button>
                  </form>
                )}
              </div>
            )}

            {(result || (gameError && !gameData && !getGameMutation.isPending)) && (
              <button onClick={handleCloseGame} className="btn-secondary mt-4 w-full">
                {t('common.close')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Contests List */}
      {contests && contests.length > 0 ? (
        // grid-cols-1 = minmax(0,1fr): без него колонка росла по самой длинной
        // ссылке в описании, и вся страница листалась вбок.
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {contests.map((contest) => (
            <div key={contest.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="break-words text-lg font-semibold">{contest.name}</h3>
                  {contest.description && (
                    <p className="mt-1 text-sm text-dark-400 [overflow-wrap:anywhere]">
                      {contest.description}
                    </p>
                  )}
                </div>
                <ContestPrizeBadge contest={contest} formatWithCurrency={formatWithCurrency} />
              </div>

              <div className="mt-4">
                {contest.already_played ? (
                  <button disabled className="btn-secondary w-full cursor-not-allowed opacity-50">
                    {t('contests.alreadyPlayed')}
                  </button>
                ) : (
                  <button onClick={() => handlePlayContest(contest)} className="btn-primary w-full">
                    {t('contests.play')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card py-12 text-center">
          <span
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl text-dark-300"
            style={{ background: 'var(--bc-chip)' }}
          >
            <GamepadIcon className="h-6 w-6" />
          </span>
          <p className="mt-4 text-dark-400">{t('contests.noContests')}</p>
        </div>
      )}
    </div>
  );
}

function ContestPrizeBadge({
  contest,
  formatWithCurrency,
}: {
  contest: ContestInfo;
  formatWithCurrency: (rubAmount: number) => string;
}) {
  const { t } = useTranslation();
  const badge = contestPrizeBadge(contest);
  if (!badge) return null;
  const label =
    badge.kind === 'days'
      ? `+${t('contests.days', { count: badge.days })}`
      : badge.kind === 'amount'
        ? `+${formatWithCurrency(badge.kopeks / 100)}`
        : badge.text;
  return (
    <div className="flex min-w-0 max-w-[50%] shrink-0 items-center gap-1 text-accent-400">
      <TrophyIcon className="shrink-0" />
      <span className="truncate text-sm font-medium">{label}</span>
    </div>
  );
}
