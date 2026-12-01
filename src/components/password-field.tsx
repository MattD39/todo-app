"use client";

import { useEffect, useId, useRef, useState } from "react";

// A password box with an eye button at its right edge: tap to show the
// password, tap again to hide it. Used on Sign in, Create account and the
// "Sign in again" box.
//
// Kept friendly to password managers (iPhone autofill, "Save password?"):
// - `autoComplete` is passed through unchanged ("current-password" to sign in,
//   "new-password" to create an account), which is what Safari reads.
// - The moment the form is sent (button or Enter), the box turns back into a
//   hidden password box, so Safari still sees a password being submitted.
// - The eye is a plain button (type="button"), so tapping it never sends the form.
// The label is a separate element (not wrapped around the box), so a tap on
// the eye can't be mistaken for a tap on the label.
export function PasswordField({
  label,
  name,
  autoComplete,
  minLength,
  labelClassName,
  inputClassName,
}: {
  label: string;
  name: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
  labelClassName: string;
  inputClassName: string;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(false);

  // Hide the password again as the form is sent. This listens on the form
  // itself, so it runs before React's own submit handling.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    function hideBeforeSending() {
      if (inputRef.current) inputRef.current.type = "password";
      setShown(false);
    }
    form.addEventListener("submit", hideBeforeSending);
    return () => form.removeEventListener("submit", hideBeforeSending);
  }, []);

  return (
    <div className={labelClassName}>
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          name={name}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          minLength={minLength}
          required
          // Shown passwords shouldn't be "fixed" by the phone keyboard.
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          // pr-12! leaves room for the eye, beating the box's own side padding.
          className={`w-full pr-12! ${inputClassName}`}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          // Keeps the cursor (and the iPhone keyboard) in the box while tapping the eye.
          onMouseDown={(e) => e.preventDefault()}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-controls={id}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-[10px] text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {shown ? (
              // Eye with a line through it: "tap to hide".
              <>
                <path d="M9.9 4.2A10.6 10.6 0 0 1 12 4c6.5 0 10 8 10 8a17.7 17.7 0 0 1-3.2 4.3M6.6 6.6C3.6 8.5 2 12 2 12s3.5 8 10 8c1.9 0 3.6-.6 5.1-1.5" />
                <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20" />
              </>
            ) : (
              // Open eye: "tap to show".
              <>
                <path d="M2 12s3.5-8 10-8 10 8 10 8-3.5 8-10 8S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </>
            )}
          </svg>
        </button>
      </div>
    </div>
  );
}
