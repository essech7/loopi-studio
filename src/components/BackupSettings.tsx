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
  decryptBackupEnvelope,
  downloadBackup,
  downloadEncryptedBackup,
  getEstimatedMediaBackupSize,
  isEncryptedBackupText,
  restoreBackupFromObject,
  validateBackup,
} from "../db/backup";
import { Lock } from "lucide-react";
import { formatFileSize } from "../utils/lolaAssets";
import ConfirmModal from "./ConfirmModal";

export default function BackupSettings() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [mediaBytes, setMediaBytes] = useState(0);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(null);
  const [pendingIsEncrypted, setPendingIsEncrypted] = useState(false);
  const [showEncryptForm, setShowEncryptForm] = useState(false);
  const [encryptPassphrase, setEncryptPassphrase] = useState("");
  const [restorePassphrase, setRestorePassphrase] = useState("");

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

  async function handleEncryptedExport() {
    setBusy(true);
    setMessage("");
    setError(false);
    try {
      const result = await downloadEncryptedBackup(encryptPassphrase);
      setEncryptPassphrase("");
      setShowEncryptForm(false);
      setMessage(
        `Encrypted backup exported! ${result.recordCount} records across ${result.tableCount} tables (${formatFileSize(result.sizeBytes)}, AES-256-GCM).`
      );
    } catch (err) {
      setError(true);
      setMessage(err instanceof Error ? err.message : "Encrypted export failed.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmAndRestore() {
    if (!pendingRestoreFile) return;
    const file = pendingRestoreFile;
    const encrypted = pendingIsEncrypted;
    const passphrase = restorePassphrase;
    setPendingRestoreFile(null);
    setPendingIsEncrypted(false);
    setRestorePassphrase("");

    setBusy(true);
    setMessage("");
    setError(false);

    try {
      const fileText = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(fileText);
      } catch {
        throw new Error("The selected file is not valid JSON.");
      }

      if (encrypted) {
        // Decrypt & validate BEFORE creating any safety backup so a wrong
        // passphrase or corrupted archive never triggers an unnecessary export.
        const decryptedBackup = await decryptBackupEnvelope(parsed, passphrase);
        // Keep the safety backup encrypted with the same passphrase (never plaintext).
        await downloadEncryptedBackup(passphrase);
        const summary = await restoreBackupFromObject(decryptedBackup);

        setMessage(
          `Restore successful! ${summary.recordCount} records restored across ${summary.tableCount} tables. Your previous data was downloaded as an encrypted safety backup (AES-256-GCM, same passphrase).`
        );
      } else {
        // Validate BEFORE downloading a safety backup.
        const validatedBackup = validateBackup(parsed);
        await downloadBackup();
        const summary = await restoreBackupFromObject(validatedBackup);

        setMessage(
          `Restore successful! ${summary.recordCount} records restored across ${summary.tableCount} tables. Your previous data was downloaded as a safety backup.`
        );
      }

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
            <Lock size={21} />
          </span>
          <div className="backup-action-copy">
            <strong>Export encrypted backup</strong>
            <span>Protect all {BACKUP_TABLE_NAMES.length} tables and attachments with AES-256-GCM before storing off-device.</span>
          </div>
          <button
            className="backup-button"
            onClick={() => setShowEncryptForm((prev) => !prev)}
            disabled={busy}
            type="button"
          >
            <Lock size={16} />
            Encrypt
          </button>
        </div>

        {showEncryptForm && (
          <div className="backup-message" style={{ flexWrap: "wrap", gap: 10 }}>
            <input
              type="password"
              autoComplete="new-password"
              value={encryptPassphrase}
              onChange={(e) => setEncryptPassphrase(e.target.value)}
              placeholder="Passphrase (min 8 characters)"
              className="backup-passphrase-input"
              aria-label="Backup encryption passphrase"
            />
            <button
              type="button"
              className="backup-button"
              disabled={busy || encryptPassphrase.length < 8}
              onClick={() => void handleEncryptedExport()}
            >
              Download encrypted
            </button>
          </div>
        )}

        <div className="backup-action-card">
          <span className="backup-action-icon">
            <Upload size={21} />
          </span>
          <div className="backup-action-copy">
            <strong>Restore a backup</strong>
            <span>Compatible with Loopi Studio backups (v1 through v8, including encrypted .enc.json). Automatically downloads a safety backup first.</span>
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
              if (!file) return;
              void file.text().then((text) => {
                setPendingIsEncrypted(isEncryptedBackupText(text));
                setRestorePassphrase("");
                setPendingRestoreFile(file);
              });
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

      {pendingRestoreFile && pendingIsEncrypted ? (
        <div className="yarn-modal-backdrop" role="dialog" aria-modal="true" aria-label="Decrypt and restore backup">
          <div className="yarn-modal" style={{ maxWidth: 440 }}>
            <div className="section-heading">
              <div>
                <div className="eyebrow">ENCRYPTED BACKUP</div>
                <h2>Enter passphrase to restore</h2>
              </div>
            </div>
            <p className="backup-description">
              Restoring &ldquo;{pendingRestoreFile.name}&rdquo; will replace current local records across {BACKUP_TABLE_NAMES.length} tables. An encrypted safety backup (AES-256-GCM, using the same passphrase) will be downloaded only after this archive decrypts and validates.
            </p>
            <input
              type="password"
              autoComplete="current-password"
              value={restorePassphrase}
              onChange={(e) => setRestorePassphrase(e.target.value)}
              placeholder="Backup passphrase"
              className="backup-passphrase-input"
              style={{ width: "100%", marginBottom: 14 }}
              aria-label="Backup decryption passphrase"
            />
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button
                type="button"
                className="yarn-button yarn-button-secondary"
                onClick={() => {
                  setPendingRestoreFile(null);
                  setPendingIsEncrypted(false);
                  setRestorePassphrase("");
                  if (fileInput.current) fileInput.current.value = "";
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="backup-button"
                disabled={!restorePassphrase || busy}
                onClick={() => void confirmAndRestore()}
              >
                Decrypt &amp; restore
              </button>
            </div>
          </div>
        </div>
      ) : pendingRestoreFile ? (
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
      ) : null}
    </section>
  );
}
