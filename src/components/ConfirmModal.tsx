import { X, AlertTriangle } from "lucide-react";
import { AtelierModal } from "./AtelierMotion";

type ConfirmModalProps = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <AtelierModal
      open={open}
      onClose={onCancel}
      className="confirm-modal"
      ariaLabel={title}
      maxWidth={440}
    >
      <div className="yarn-modal-heading">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className={`confirm-badge ${danger ? "danger" : ""}`}>
            <AlertTriangle size={18} />
          </span>
          <h2>{title}</h2>
        </div>
        <button type="button" onClick={onCancel} aria-label="Close confirmation">
          <X size={18} />
        </button>
      </div>
      <p className="confirm-message">{message}</p>
      <div className="yarn-modal-actions">
        <button type="button" className="yarn-button yarn-button-secondary" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`yarn-button ${danger ? "btn-danger" : "yarn-button-primary"}`}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </AtelierModal>
  );
}
