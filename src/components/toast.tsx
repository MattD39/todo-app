"use client";

import { createContext, use, useCallback, useRef, useState } from "react";

// The short message at the bottom of the screen ("Task deleted", "Deleted
// Groceries · Undo"). The task screens get it from TaskEditorProvider; the
// Lists screens from ListsToastProvider (src/app/lists/layout.tsx), which
// stays put while you move between Lists and a list, so "Deleted Groceries ·
// Undo" still shows after leaving the deleted list.

// A toast can carry one button, e.g. Undo.
export type ToastAction = { label: string; onClick: () => void };
type Toast = { message: string; action?: ToastAction };
type ShowToastFn = (message: string, action?: ToastAction, ms?: number) => void;

export const ShowToast = createContext<ShowToastFn>(() => {});

export function useToast() {
  return use(ShowToast);
}

// The toast's state: what's showing, and how to show or hide one.
export function useToastState() {
  const [current, setCurrent] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setCurrent(null);
  }, []);
  const show = useCallback<ShowToastFn>((message, action, ms) => {
    setCurrent({ message, action });
    clearTimeout(timer.current);
    // Longer when there's a button, so there's time to tap it.
    timer.current = setTimeout(() => setCurrent(null), ms ?? (action ? 6000 : 2600));
  }, []);
  return { current, show, hide };
}

// The toast itself.
export function ToastBubble({ current, hide }: { current: Toast | null; hide: () => void }) {
  return (
    // aria-live: screen readers announce the message when it appears.
    <div role="status" aria-live="polite">
      {current && (
        <div className="fixed bottom-[calc(64px+86px+env(safe-area-inset-bottom,0px))] left-1/2 z-30 flex w-max max-w-[calc(100%-32px)] -translate-x-1/2 items-center gap-3 rounded-full bg-ink px-4 py-2.5 text-center text-[0.9rem] text-bg">
          <span>{current.message}</span>
          {current.action && (
            <button
              type="button"
              onClick={() => {
                const { onClick } = current.action!;
                hide();
                onClick();
              }}
              // Negative margin: a bigger tap target without a taller bar.
              className="-my-2 -mr-2 rounded-full px-2 py-2 font-bold text-accent-soft underline underline-offset-2"
            >
              {current.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// A toast for screens without the task editor (Lists).
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { current, show, hide } = useToastState();
  return (
    <ShowToast value={show}>
      {children}
      <ToastBubble current={current} hide={hide} />
    </ShowToast>
  );
}
