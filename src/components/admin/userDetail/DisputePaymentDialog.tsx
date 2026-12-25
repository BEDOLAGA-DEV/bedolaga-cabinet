import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import {
  adminUsersApi,
  type DisputeTransactionResponse,
  type UserTransactionItem,
} from '@/api/adminUsers';
import { useMoney } from '@/components/admin/users';
import { Button } from '@/components/primitives/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/primitives/Dialog';
import { getLocalizedApiErrorMessage } from '@/utils/api-error-display';

const REASON_MAX = 500;

interface DisputePaymentDialogProps {
  userId: number;
  transaction: UserTransactionItem | null;
  onClose: () => void;
  /** Called after a successful dispute; the caller refreshes the list. */
  onDisputed: () => void;
}

/** «Оспорить платёж»: сторно реферальных комиссий с этого платежа. */
export function DisputePaymentDialog({
  userId,
  transaction,
  onClose,
  onDisputed,
}: DisputePaymentDialogProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const ns = 'admin.users.detail.operations.dispute';
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<DisputeTransactionResponse | null>(null);

  const mutation = useMutation({
    mutationFn: () => adminUsersApi.disputeTransaction(userId, transaction!.id, reason),
    onSuccess: (data) => {
      setOutcome(data);
      onDisputed();
    },
  });

  const close = () => {
    setReason('');
    setOutcome(null);
    mutation.reset();
    onClose();
  };

  return (
    <Dialog open={transaction !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(`${ns}.title`)}</DialogTitle>
          <DialogDescription>{t(`${ns}.warning`)}</DialogDescription>
        </DialogHeader>

        {outcome ? (
          <div role="status" className="space-y-1 text-sm text-dark-200">
            <p>
              {t(`${ns}.result`, {
                n: outcome.earnings_reversed,
                reversed: money(outcome.reversed_kopeks / 100),
                debited: money(outcome.debited_kopeks / 100),
              })}
            </p>
            {outcome.shortfall_kopeks > 0 && (
              <p className="text-warning-400">
                {t(`${ns}.shortfall`, { amount: money(outcome.shortfall_kopeks / 100) })}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <label htmlFor="dispute-reason" className="block text-sm font-medium text-dark-300">
              {t(`${ns}.reason`)}
            </label>
            <textarea
              id="dispute-reason"
              className="input min-h-[80px] w-full"
              value={reason}
              maxLength={REASON_MAX}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t(`${ns}.reasonPlaceholder`)}
            />
            {mutation.isError && (
              <p role="alert" className="text-sm text-error-400">
                {getLocalizedApiErrorMessage(mutation.error, t('common.error'), t)}
              </p>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          {outcome ? (
            <Button onClick={close}>{t('common.close')}</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                loading={mutation.isPending}
                onClick={() => mutation.mutate()}
              >
                {t(`${ns}.confirm`)}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
