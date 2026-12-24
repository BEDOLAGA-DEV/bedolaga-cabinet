import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type ExportKind } from '@/api/raffles';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { DownloadIcon } from '@/components/icons';
import { raffleErrorMessage } from '@/utils/raffle';

const KINDS: ExportKind[] = ['participants', 'tickets', 'accruals', 'winners'];

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Выгрузка CSV (право raffle:pii — в файлах контакты). XLSX на бэкенде нет
 * (openpyxl не в зависимостях), поэтому кнопки XLSX не показываются.
 */
export function ExportButtons({
  raffleId,
  kinds = KINDS,
}: {
  raffleId: number;
  kinds?: ExportKind[];
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: ExportKind) => {
    setBusy(kind);
    setError(null);
    try {
      const blob = await adminRafflesApi.exportCsv(raffleId, kind);
      download(blob, `raffle-${raffleId}-${kind}-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (err) {
      setError(raffleErrorMessage(err, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <PermissionGate permission="raffle:pii">
      <div className="space-y-1">
        <div className="flex flex-wrap gap-2">
          {kinds.map((kind) => (
            <button
              key={kind}
              type="button"
              className="btn-secondary"
              disabled={busy !== null}
              onClick={() => run(kind)}
            >
              <DownloadIcon className="h-4 w-4" />
              {t('admin.raffles.export.csv', { kind: t(`admin.raffles.export.kind.${kind}`) })}
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-xs text-error-400">
            {error}
          </p>
        )}
      </div>
    </PermissionGate>
  );
}
