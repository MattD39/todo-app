"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useFormStatus } from "react-dom";
import { signOut } from "@/app/login/actions";

// Settings → Account: the row on the main Settings screen (your email as a
// small grey line under it), and the screen it opens inside the sheet, with
// Change password, Sign out and Sign out of all devices.
//
// The "are you sure?" boxes for both sign-outs stay in settings-menu.tsx:
// they must sit outside the sheet's <dialog> (see the note there).

export function AccountRow({
  email,
  onOpen,
  focusOnMount,
}: {
  email: string;
  onOpen: () => void;
  focusOnMount: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusOnMount) ref.current?.focus();
  }, [focusOnMount]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      className="mt-3.5 flex w-full items-center gap-2 rounded-[14px] border border-line bg-surface p-4 text-left first:mt-0"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-bold">Account</span>
        <span className="text-[0.85rem] text-muted [overflow-wrap:anywhere]">{email}</span>
      </span>
      <span aria-hidden className="text-[1.2rem] leading-none text-muted">
        ›
      </span>
    </button>
  );
}

export function AccountScreen({
  email,
  onBack,
  onClose,
  onChangePassword,
  focusPasswordRow,
  scrollRef,
  signOutForm,
  onSignOut,
  onSignOutAll,
  signingOutAll,
  signOutAllError,
}: {
  email: string;
  onBack: () => void;
  onClose: () => void; // shuts the whole Settings sheet
  onChangePassword: () => void;
  focusPasswordRow: boolean; // back from Change password: focus its row, not "‹ Settings"
  scrollRef: RefObject<HTMLDivElement | null>; // what scrolls (for swipe down to close)
  signOutForm: RefObject<HTMLFormElement | null>; // submitted after "Sign out?" is confirmed
  onSignOut: () => void; // asks "Sign out?"
  onSignOutAll: () => void; // asks "Sign out everywhere?"
  signingOutAll: boolean;
  signOutAllError: string | null;
}) {
  const backRef = useRef<HTMLButtonElement>(null);
  const passwordRowRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusPasswordRow) passwordRowRef.current?.focus({ preventScroll: true });
    else backRef.current?.focus({ preventScroll: true });
  }, [focusPasswordRow]);

  return (
    <>
      {/* The header is the handle: swiping down from it closes the sheet. */}
      <div data-sheet-handle className="flex-none px-[max(1rem,env(safe-area-inset-left,0px))] pt-2.5 pb-2">
        <div className="mx-auto mb-2.5 h-1 w-10 rounded bg-line computer:invisible" aria-hidden />
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <button
            ref={backRef}
            type="button"
            onClick={onBack}
            className="justify-self-start py-1.5 pr-3 font-bold text-accent"
          >
            ‹ Settings
          </button>
          <h2 id="settings-title" className="font-display text-[1.2rem] font-bold">
            Account
          </h2>
          <button type="button" onClick={onClose} className="justify-self-end p-1.5 text-muted">
            Close
          </button>
        </div>
      </div>

      {/* pt-1.5: room for the first button's focus outline, which the
          scrolling area would otherwise cut off. */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[max(1rem,env(safe-area-inset-left,0px))] pt-1.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
      >
        <section className="rounded-[14px] border border-line bg-surface p-4">
          <p className="text-[0.95rem]">
            Signed in as <b className="[overflow-wrap:anywhere]">{email}</b>
          </p>
          <button
            ref={passwordRowRef}
            type="button"
            onClick={onChangePassword}
            className="mt-3.5 flex w-full items-center gap-2 rounded-xl border border-line bg-bg p-3 text-left font-bold"
          >
            <span className="flex-1">Change password</span>
            <span aria-hidden className="text-[1.2rem] leading-none text-muted">
              ›
            </span>
          </button>
        </section>

        {/* The same sign-out form as before; the button asks "are you sure?"
            first, and a yes submits it. The server then sends you to /login. */}
        <form ref={signOutForm} action={signOut}>
          <SignOutButton onClick={onSignOut} />
        </form>
        <button
          type="button"
          onClick={onSignOutAll}
          disabled={signingOutAll}
          className="mt-2.5 w-full rounded-xl border border-line bg-surface p-3 font-bold text-high disabled:opacity-50"
        >
          {signingOutAll ? "Signing out everywhere…" : "Sign out of all devices"}
        </button>
        {signOutAllError && (
          <p role="alert" className="mt-2 text-[0.9rem] text-high">
            {signOutAllError}
          </p>
        )}
      </div>
    </>
  );
}

// Inside the form so it can tell when the form is busy sending.
function SignOutButton({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className="mt-3.5 w-full rounded-xl border border-line bg-surface p-3 font-bold text-high disabled:opacity-50"
    >
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
