import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type ExportFormat, type ExportKind } from '@/api/raffles';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { DownloadIcon } from '@/components/icons';
import { raffleErrorMessage } from '@/utils/raffle';

const KINDS: ExportKind[] = ['participants', 'tickets', 'accruals', 'winners'];
const FORMATS: ExportFormat[] = ['csv', 'xlsx'];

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

/** Выгрузка CSV и XLSX (право raffle:pii — в файлах контакты; каждая выгрузка журналируется). */
export function ExportButtons({
  raffleId,
  kinds = KINDS,
}: {
  raffleId: number;
  kinds?: ExportKind[];
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: ExportKind, format: ExportFormat) => {
    setBusy(`${kind}:${format}`);
    setError(null);
    try {
      const blob = await adminRafflesApi.exportFile(raffleId, kind, format);
      download(
        blob,
        `raffle-${raffleId}-${kind}-${new Date().toISOString().slice(0, 10)}.${format}`,
      );
    } catch (err) {
      setError(raffleErrorMessage(err, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <PermissionGate permission="raffle:pii">
      <div className="space-y-1">
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          {kinds.map((kind) => (
            <div
              key={kind}
              role="group"
              aria-label={t(`admin.raffles.export.kind.${kind}`)}
              className="flex items-center gap-1 rounded-xl bg-dark-700/40 py-1 pe-1 ps-3"
            >
              <DownloadIcon className="h-4 w-4 text-dark-400" />
              <span className="me-1 flex-1 text-sm text-dark-300">
                {t(`admin.raffles.export.kind.${kind}`)}
              </span>
              {FORMATS.map((format) => (
                <button
                  key={format}
                  type="button"
                  className="rounded-lg bg-dark-700 px-2.5 py-1 text-xs font-medium text-dark-100 hover:bg-dark-600 disabled:opacity-50"
                  disabled={busy !== null}
                  aria-label={t(`admin.raffles.export.${format}`, {
                    kind: t(`admin.raffles.export.kind.${kind}`),
                  })}
                  onClick={() => run(kind, format)}
                >
                  {busy === `${kind}:${format}` ? t('common.loading') : format.toUpperCase()}
                </button>
              ))}
            </div>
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
