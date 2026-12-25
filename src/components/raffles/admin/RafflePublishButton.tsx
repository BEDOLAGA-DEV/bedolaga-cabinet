import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type AdminRaffleDetail, type CatchUpChoiceRequired } from '@/api/raffles';
import { Button } from '@/components/primitives/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/primitives/Dialog';
import { catchUpChoiceFromError, formatDateTime } from '@/utils/raffle';

interface Props {
  raffle: Pick<AdminRaffleDetail, 'id' | 'is_published'>;
  disabled?: boolean;
  onDone: (next: AdminRaffleDetail) => void;
  onError: (err: unknown) => void;
}

/**
 * «Опубликовать» / «Скрыть». Обратная публикация активного розыгрыша, за время
 * выключения которого пришли платежи, отвечает `409 catch_up_choice_required` —
 * тогда админ решает в диалоге, начислять ли за них билеты, и запрос уходит повторно
 * с `catch_up_missed`.
 */
export function RafflePublishButton({ raffle, disabled, onDone, onError }: Props) {
  const { t, i18n } = useTranslation();
  const [choice, setChoice] = useState<CatchUpChoiceRequired | null>(null);

  const mutation = useMutation({
    mutationFn: (catchUp?: boolean) =>
      raffle.is_published
        ? adminRafflesApi.transition(raffle.id, 'unpublish')
        : adminRafflesApi.publish(raffle.id, catchUp),
    onSuccess: (next) => {
      setChoice(null);
      onDone(next);
    },
    onError: (err) => {
      const required = catchUpChoiceFromError(err);
      if (required) {
        setChoice(required);
        return;
      }
      setChoice(null);
      onError(err);
    },
  });

  const pausedWindow =
    choice?.paused_from && choice.paused_until
      ? t('admin.raffles.catchUp.window', {
          from: formatDateTime(choice.paused_from, i18n.language),
          to: formatDateTime(choice.paused_until, i18n.language),
        })
      : null;

  return (
    <>
      <button
        type="button"
        className="btn-secondary"
        disabled={disabled || mutation.isPending}
        onClick={() => mutation.mutate(undefined)}
      >
        {t(
          raffle.is_published ? 'admin.raffles.actions.unpublish' : 'admin.raffles.actions.publish',
        )}
      </button>

      <Dialog
        open={choice !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setChoice(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('admin.raffles.catchUp.title')}</DialogTitle>
            <DialogDescription>
              {t('admin.raffles.catchUp.question', { count: choice?.missed_payments ?? 0 })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm text-dark-300">
            {pausedWindow && <p>{pausedWindow}</p>}
            <p>{t('admin.raffles.catchUp.yesHint')}</p>
            <p>{t('admin.raffles.catchUp.noHint')}</p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" disabled={mutation.isPending} onClick={() => setChoice(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="secondary"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(false)}
            >
              {t('admin.raffles.catchUp.no')}
            </Button>
            <Button loading={mutation.isPending} onClick={() => mutation.mutate(true)}>
              {t('admin.raffles.catchUp.yes')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
