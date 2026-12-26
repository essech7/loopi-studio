import { useEffect, useRef, useState } from "react";
import {
  Download,
  Upload,
  ShieldCheck,
  Database,
  FileJson,
  AlertTriangle,
} from "lucide-react";
import {
  BACKUP_TABLE_NAMES,
  downloadBackup,
  getEstimatedMediaBackupSize,
  restoreBackup,
} from "../db/backup";
import { formatFileSize } from "../utils/lolaAssets";
import ConfirmModal from "./ConfirmModal";

export default function BackupSettings() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [mediaBytes, setMediaBytes] = useState(0);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(null);

  useEffect(() => {
    void getEstimatedMediaBackupSize().then(setMediaBytes).catch(() => {});
  }, []);

  async function handleExport() {
    setBusy(true);
    setMessage("");
    setError(false);

    try {
      const result = await downloadBackup();
      setMessage(
        `Backup exported! ${result.recordCount} records across ${result.tableCount} tables (${formatFileSize(result.sizeBytes)}).`
      );
      const nextBytes = await getEstimatedMediaBackupSize();
      setMediaBytes(nextBytes);
    } catch (err) {
      setError(true);
      setMessage(err instanceof Error ? err.message : "Backup export failed.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmAndRestore() {
    if (!pendingRestoreFile) return;
    const file = pendingRestoreFile;
    setPendingRestoreFile(null);

    setBusy(true);
    setMessage("");
    setError(false);

    try {
      await downloadBackup();
      const summary = await restoreBackup(file);

      setMessage(
        `Restore successful! ${summary.recordCount} records restored across ${summary.tableCount} tables. Your previous data was downloaded as a safety backup.`
      );
      const nextBytes = await getEstimatedMediaBackupSize();
      setMediaBytes(nextBytes);
    } catch (err) {
      setError(true);
      setMessage(
        err instanceof Error ? err.message : "Backup restoration failed."
      );
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <section className="panel backup-panel">
      <div className="section-heading">
        <div>
          <div className="eyebrow">KEEP YOUR WORK SAFE</div>
          <h2>Data &amp; backups</h2>
        </div>
        <ShieldCheck className="heading-decoration" size={21} />
      </div>

      <p className="backup-description">
        All {BACKUP_TABLE_NAMES.length} studio tables — including Mystery Scoop tiers, Card Library &amp; artwork, saved reveals, Custom Orders, Pattern Library files, and settings — are stored locally on this device and included in every backup.
      </p>

      {mediaBytes > 8 * 1024 * 1024 && (
        <div className="backup-message backup-warning-note" role="status">
          <AlertTriangle size={16} />
          <span>
            Uploaded attachments currently total {formatFileSize(mediaBytes)}. Backups remain safe, though JSON files will include those encoded attachments.
          </span>
        </div>
      )}

      <div className="backup-actions">
        <div className="backup-action-card">
          <span className="backup-action-icon">
            <Download size={21} />
          </span>
          <div className="backup-action-copy">
            <strong>Export a complete backup</strong>
            <span>Download all {BACKUP_TABLE_NAMES.length} tables and uploaded files into one JSON archive.</span>
          </div>
          <button
            className="backup-button"
            onClick={() => void handleExport()}
            disabled={busy}
            type="button"
          >
            <Download size={16} />
            Export
          </button>
        </div>

        <div className="backup-action-card">
          <span className="backup-action-icon">
            <Upload size={21} />
          </span>
          <div className="backup-action-copy">
            <strong>Restore a backup</strong>
            <span>Compatible with Loopi Studio backups (v1 through v6). Automatically downloads a safety backup first.</span>
          </div>
          <button
            className="backup-button"
            onClick={() => fileInput.current?.click()}
            disabled={busy}
            type="button"
          >
            <Upload size={16} />
            Restore
          </button>

          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) setPendingRestoreFile(file);
            }}
          />
        </div>
      </div>

      {busy && (
        <div className="backup-status">
          <Database size={16} />
          Processing your data. Please don&apos;t close Loopi Studio...
        </div>
      )}

      {message && (
        <div className={`backup-message ${error ? "backup-error" : ""}`}>
          {error ? <FileJson size={17} /> : <ShieldCheck size={17} />}
          <span>{message}</span>
        </div>
      )}

      <div className="backup-footnote">
        <ShieldCheck size={15} />
        <span>
          Backup files contain private customer and business records. Store them somewhere secure and never commit them to a public repository.
        </span>
      </div>

      {pendingRestoreFile && (
        <ConfirmModal
          open
          title="Restore Loopi Studio backup?"
          message={`Restoring "${pendingRestoreFile.name}" will replace all current records across ${BACKUP_TABLE_NAMES.length} tables. A safety backup of your current data will be downloaded first.`}
          confirmLabel="Download safety backup & restore"
          onConfirm={() => void confirmAndRestore()}
          onCancel={() => {
            setPendingRestoreFile(null);
            if (fileInput.current) fileInput.current.value = "";
          }}
        />
      )}
    </section>
  );
}
