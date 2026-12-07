"use client";

import { useEffect, useRef, useState, useTransition, type RefObject } from "react";
import { changePassword } from "@/app/login/actions";
import { MIN_PASSWORD_LENGTH } from "@/lib/invites";
import { PasswordField } from "./password-field";

// Settings → Account → Change password: a screen inside the Settings sheet
// (like Categories) with Current password, New password and Type it again.
// The server checks the current password, saves the new one and signs out
// every other device (see changePassword in src/app/login/actions.ts).
//
// For iPhone Passwords and other password managers: a hidden email box
// (autoComplete "username") tells them which account the new password
// belongs to, and the form is really "submitted" (the submit event fires),
// which is when Safari offers to save it.
export function ChangePasswordScreen({
  email,
  onBack,
  onClose,
  scrollRef,
}: {
  email: string;
  onBack: () => void;
  onClose: () => void; // shuts the whole Settings sheet
  scrollRef: RefObject<HTMLDivElement | null>; // what scrolls (for swipe down to close)
}) {
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    backRef.current?.focus({ preventScroll: true });
  }, []);
  const [saving, startSaving] = useTransition();
  // What the last try said: an error, or that it worked.
  const [result, setResult] = useState<{ ok: true } | { ok: false; error: string } | null>(null);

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
            ‹ Account
          </button>
          <h2 id="settings-title" className="font-display text-[1.2rem] font-bold">
            Change password
          </h2>
          <button type="button" onClick={onClose} className="justify-self-end p-1.5 text-muted">
            Close
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[max(1rem,env(safe-area-inset-left,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
      >
        <form
          className="flex flex-col gap-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            setResult(null);
            startSaving(async () => {
              try {
                const answer = await changePassword(data.get("current"), data.get("password"), data.get("confirm"));
                setResult(answer);
                if (answer.ok) form.reset();
              } catch {
                setResult({
                  ok: false,
                  error: "Couldn't change your password. Check your connection and try again.",
                });
              }
            });
          }}
        >
          {/* Not shown: tells password managers which account this is. */}
          <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
          <PasswordField
            label="Current password"
            name="current"
            autoComplete="current-password"
            labelClassName={labelClass}
            inputClassName={inputClass}
          />
          <PasswordField
            label={`New password (at least ${MIN_PASSWORD_LENGTH} characters)`}
            name="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            labelClassName={labelClass}
            inputClassName={inputClass}
          />
          <PasswordField
            label="Type the new password again"
            name="confirm"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            labelClassName={labelClass}
            inputClassName={inputClass}
          />

          {result && !result.ok && (
            <p role="alert" className="text-[0.9rem] text-high">
              {result.error}
            </p>
          )}
          {result?.ok && (
            <p role="status" className="rounded-xl border border-line bg-surface p-3.5 text-[0.92rem]">
              <b>Password changed.</b> You&apos;re still signed in here. Your other devices are signed out (it can take
              up to an hour), and if you connected Claude or Grok to your tasks, connect it again.
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-accent p-3.5 text-base font-bold text-accent-ink disabled:opacity-60"
          >
            {saving ? "Changing…" : "Change password"}
          </button>
          <p className="text-[0.85rem] text-muted">
            After the change, every other device is signed out. Notifications on them stay on.
          </p>
        </form>
      </div>
    </>
  );
}

const inputClass = "rounded-[10px] border border-line bg-surface px-3 py-2.5 text-base font-normal text-ink";
const labelClass = "flex flex-col gap-1.5 text-[0.8rem] font-bold text-muted";
