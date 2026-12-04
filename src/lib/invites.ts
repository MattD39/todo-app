// The invite list for the beta: who may create an account.
//
// The list itself is NOT in the code (the repo is public). It lives in the
// INVITED_EMAILS setting (Vercel, and .env.local on your computer): emails
// separated by commas, e.g. "a@example.com, b@example.com". Spaces and capital
// letters don't matter. An empty or missing setting means nobody can sign up.
//
// Plain rules only (no Supabase, no database), so `npm run check:invites`
// can test them for free.

export const MIN_PASSWORD_LENGTH = 8;

// "  Friend@Example.COM " → "friend@example.com"
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// "a@x.com, B@y.com,," → {"a@x.com", "b@y.com"}. Newlines and semicolons also
// work as separators, in case a list gets pasted in from somewhere else.
export function parseInviteList(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(/[,;\s]+/)
      .map(normalizeEmail)
      .filter((email) => email.includes("@")),
  );
}

export function isInvited(email: string, raw: string | undefined): boolean {
  const wanted = normalizeEmail(email);
  return wanted !== "" && parseInviteList(raw).has(wanted);
}

// Checks the form before anything else happens. Returns a message to show,
// or null if it looks fine.
export function checkSignUpForm(email: string, password: string, confirm: string): string | null {
  if (!email.trim() || !password) return "Enter your email and a password.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "That doesn't look like an email address.";
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`;
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}

// Settings → Change password: the form checks before anything is sent to
// Supabase. Same length rule as sign-up. Returns a message, or null if fine.
// (Whether the current password is right is checked on the server.)
export function checkPasswordChange(current: string, next: string, confirm: string): string | null {
  if (!current || !next || !confirm) return "Fill in all three boxes.";
  if (next.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters for your new password.`;
  if (next !== confirm) return "The two new passwords don't match.";
  if (next === current) return "Your new password is the same as your current one.";
  return null;
}
