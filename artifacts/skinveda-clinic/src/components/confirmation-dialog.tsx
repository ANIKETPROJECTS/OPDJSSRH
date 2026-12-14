import { useId, type ReactNode } from "react";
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

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4"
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
        className="w-full max-w-md rounded-2xl border border-border bg-white p-6 shadow-2xl"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
      >
        <h2 id={titleId} className="text-lg font-semibold text-foreground" data-testid={`${testId}-title`}>{title}</h2>
        <p id={descriptionId} className="mt-2 text-sm leading-6 text-muted-foreground" data-testid={`${testId}-description`}>{description}</p>
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button type="button" data-testid={`${testId}-cancel`} onClick={onCancel} autoFocus>{cancelLabel}</Button>
          <Button type="button" variant="danger" data-testid={`${testId}-confirm`} onClick={onConfirm} disabled={confirmDisabled}>{confirmLabel}</Button>
        </div>
      </section>
    </div>
  );
}
