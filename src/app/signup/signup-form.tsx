"use client";

import Link from "next/link";
import { useActionState, useEffect } from "react";
import { announceSignedIn } from "@/components/signed-in";
import { MIN_PASSWORD_LENGTH } from "@/lib/invites";
import { createAccount, type SignUpState } from "./actions";

const initialState: SignUpState = { error: null, notInvited: false, email: "" };

const inputClass = "rounded-[10px] border border-line bg-surface px-3 py-2.5 text-base font-normal text-ink";
const labelClass = "flex flex-col gap-1.5 text-[0.8rem] font-bold text-muted";

export function SignUpForm() {
  const [state, formAction, pending] = useActionState(createAccount, initialState);

  // Same as the sign-in page: leaving this page means you're signed in.
  useEffect(() => () => announceSignedIn(), []);

  return (
    <form action={formAction} className="flex flex-col gap-3.5">
      <label className={labelClass}>
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          defaultValue={state.email}
          className={inputClass}
        />
      </label>
      <label className={labelClass}>
        Password
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          required
          className={inputClass}
        />
      </label>
      <label className={labelClass}>
        Type the password again
        <input
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          required
          className={inputClass}
        />
      </label>

      {state.notInvited && (
        <div role="alert" className="rounded-xl border border-line bg-surface p-3.5 text-[0.92rem]">
          <p className="font-bold">This app is invite-only for now.</p>
          <p className="mt-1 text-muted">
            That email isn&apos;t on the invite list. If you were invited, check it&apos;s the same email you gave.
            Otherwise, thanks for your interest!
          </p>
        </div>
      )}
      {state.error && (
        <p role="alert" className="text-[0.92rem] text-high">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-1 rounded-xl bg-accent p-3.5 text-base font-bold text-accent-ink disabled:opacity-60"
      >
        {pending ? "Creating account…" : "Create account"}
      </button>

      <p className="mt-2 text-center text-[0.92rem] text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-bold text-accent underline-offset-2 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
