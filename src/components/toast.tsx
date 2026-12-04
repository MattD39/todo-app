"use client";

import { createContext, use, useCallback, useRef, useState } from "react";

// The short message at the bottom of the screen ("Task deleted", "Deleted
// Groceries · Undo"). The task screens get it from TaskEditorProvider; the
// Lists screens from ListsFrame (src/components/lists-frame.tsx, in the Lists
// layout), which stays put while you move between Lists and a list, so
// "Deleted Groceries · Undo" still shows after leaving the deleted list.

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

// The toast itself. `placement`: where it sits; by default fixed above the
// tab bar and the Add task button. The Lists screens put it inside their own
// box instead, so it can sit above the iPhone keyboard (lists-frame.tsx).
const DEFAULT_PLACEMENT = "fixed bottom-[calc(4rem+5.375rem+env(safe-area-inset-bottom,0px))]";
export function ToastBubble({
  current,
  hide,
  placement = DEFAULT_PLACEMENT,
}: {
  current: Toast | null;
  hide: () => void;
  placement?: string;
}) {
  return (
    // aria-live: screen readers announce the message when it appears.
    <div role="status" aria-live="polite">
      {current && (
        <div className={`${placement} left-1/2 z-30 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 rounded-full bg-ink px-4 py-2.5 text-center text-[0.9rem] text-bg`}>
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

