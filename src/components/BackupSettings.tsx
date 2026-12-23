
import { useRef, useState } from "react";
import {
  Download,
  Upload,
  ShieldCheck,
  Database,
  FileJson,
} from "lucide-react";
import { downloadBackup, restoreBackup } from "../db/backup";

export default function BackupSettings() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  async function handleExport() {
    setBusy(true);
    setMessage("");
    setError(false);

    try {
      await downloadBackup();
      setMessage("Your Loopi Studio backup has been prepared.");
    } catch (err) {
      setError(true);
      setMessage(
        err instanceof Error ? err.message : "Backup export failed."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(file: File) {
    if (!window.confirm(
      "Restoring this backup will replace all current Loopi Studio records. Before proceeding, a safety backup of your current data will be downloaded. Do you want to continue?"
    )) {
      if (fileInput.current) fileInput.current.value = "";
      return;
    }

    setBusy(true);
    setMessage("");
    setError(false);

    try {
      // Preserve the current database before replacing its contents.
      await downloadBackup();

      const summary = await restoreBackup(file);

      setMessage(
        `Restore successful! ${summary.recordCount} records restored across 11 tables. Your previous data was downloaded as a safety backup.`
      );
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
          <h2>Data & backups</h2>
        </div>
        <ShieldCheck className="heading-decoration" size={21} />
      </div>

      <p className="backup-description">
        Your business records are stored locally on this device.
        Create backups regularly so your Loopi data stays protected.
      </p>

      <div className="backup-actions">
        <div className="backup-action-card">
          <span className="backup-action-icon">
            <Download size={21} />
          </span>
          <div className="backup-action-copy">
            <strong>Export a backup</strong>
            <span>Download all your records into one JSON file.</span>
          </div>
          <button
            className="backup-button"
            onClick={handleExport}
            disabled={busy}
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
            <span>Replace your current records using a previous backup.</span>
          </div>
          <button
            className="backup-button"
            onClick={() => fileInput.current?.click()}
            disabled={busy}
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
              if (file) void handleRestore(file);
            }}
          />
        </div>
      </div>

      {busy && (
        <div className="backup-status">
          <Database size={16} />
          Processing your data. Please don't close Loopi Studio...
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
          Backup files contain private business information. Keep them
          somewhere secure and never upload them to your public repository.
        </span>
      </div>
    </section>
  );
}
