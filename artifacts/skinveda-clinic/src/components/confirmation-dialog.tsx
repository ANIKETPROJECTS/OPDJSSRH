import { useId, type ReactNode } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Button } from "./clinic-ui";

type ConfirmationDialogProps = {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
  testId: string;
  children?: ReactNode;
  confirmDisabled?: boolean;
};

export function ConfirmationDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = "Keep editing",
  onCancel,
  onConfirm,
  testId,
  children,
  confirmDisabled = false,
}: ConfirmationDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const isDeletion = /delete|remove/i.test(`${title} ${confirmLabel}`);
  const ConfirmationIcon = isDeletion ? Trash2 : AlertTriangle;

  return (
    <div
      className="confirmation-dialog-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4"
      data-testid={`${testId}-backdrop`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="confirmation-dialog-surface w-full max-w-lg border border-border bg-white p-6 shadow-2xl"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
      >
        <div className="confirmation-dialog-heading">
          <span className={`confirmation-dialog-icon${isDeletion ? " is-danger" : ""}`} aria-hidden="true"><ConfirmationIcon size={21} /></span>
          <div className="min-w-0">
            <p className="confirmation-dialog-eyebrow">{isDeletion ? "Permanent deletion" : "Please confirm"}</p>
            <h2 id={titleId} className="confirmation-dialog-title" data-testid={`${testId}-title`}>{title}</h2>
          </div>
        </div>
        <p id={descriptionId} className={`confirmation-dialog-description${isDeletion ? " is-danger" : ""}`} data-testid={`${testId}-description`}>{description}</p>
        {children && <div className="mt-4">{children}</div>}
        <div className="confirmation-dialog-actions mt-6 flex flex-wrap justify-end gap-3">
          <Button type="button" data-testid={`${testId}-cancel`} onClick={onCancel} autoFocus>{cancelLabel}</Button>
          <Button type="button" variant="danger" data-testid={`${testId}-confirm`} onClick={onConfirm} disabled={confirmDisabled}>{confirmLabel}</Button>
        </div>
      </section>
    </div>
  );
}
