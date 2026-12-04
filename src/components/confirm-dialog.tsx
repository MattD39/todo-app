"use client";

import { useRef } from "react";
import { useBackdropClose } from "./use-backdrop-close";
import { reopened, useModalDialog } from "./use-modal-dialog";

// A small "Are you sure?" pop-up in the app's own style (the browser's
// built-in confirm() box looks out of place, especially on iPhone).
// Escape, Cancel, or a tap on the dimmed area all count as "no".
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropClose = useBackdropClose(onCancel);

  useModalDialog(dialogRef);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-body"
      onClose={(e) => {
        if (reopened(e)) return;
        onCancel();
      }}
      {...backdropClose}
      className="m-auto w-[min(22.5rem,calc(100%-2rem))] rounded-[18px] bg-bg p-0 text-ink backdrop:bg-[rgba(10,16,12,.45)]"
    >
      <div className="sheet-in p-5">
        <h2 id="confirm-title" className="font-display text-[1.15rem] font-bold">
          {title}
        </h2>
        <div id="confirm-body" className="mt-1.5 text-[0.95rem] text-muted">
          {children}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-line bg-surface p-3 font-bold text-ink"
          >
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className="rounded-xl bg-accent p-3 font-bold text-accent-ink">
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
