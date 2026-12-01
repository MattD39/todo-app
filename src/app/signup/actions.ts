"use server";

import { redirect } from "next/navigation";
import { checkSignUpForm, isInvited, normalizeEmail } from "@/lib/invites";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { signInHere } from "../login/actions";

export type SignUpState = { error: string | null; notInvited: boolean; email: string };

// "Create account". Order matters:
// 1. check the form;
// 2. check the invite list (INVITED_EMAILS) — not on it → the invite-only
//    message, and nothing is sent to Supabase at all;
// 3. create the account with the secret key, already confirmed (Supabase's
//    built-in email only reaches your own Supabase team, so a "confirm your
//    email" message would never arrive);
// 4. sign in, and go to Today.
// Signing in never looks at the list, so existing accounts (yours) aren't affected.
export async function createAccount(_prev: SignUpState, formData: FormData): Promise<SignUpState> {
  const typed = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  const problem = checkSignUpForm(typed, password, confirm);
  if (problem) return { error: problem, notInvited: false, email: typed };

  const email = normalizeEmail(typed);
  if (!isInvited(email, process.env.INVITED_EMAILS)) {
    return { error: null, notInvited: true, email: typed };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    console.error("Sign-up: SUPABASE_SECRET_KEY isn't set, so no account can be created.");
    return { error: "Sign-ups aren't switched on yet. Try again later.", notInvited: false, email: typed };
  }

  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) {
    // Only someone on the invite list gets this far, so saying "already
    // exists" doesn't tell strangers anything.
    if (error.code === "email_exists" || error.code === "user_already_exists") {
      return { error: "There's already an account with this email. Sign in instead.", notInvited: false, email: typed };
    }
    if (error.code === "weak_password") {
      return { error: "Supabase says that password is too weak. Try a longer one.", notInvited: false, email: typed };
    }
    console.error("Sign-up failed:", error.status, error.code);
    return { error: "Couldn't create your account. Check your connection and try again.", notInvited: false, email: typed };
  }

  const signedIn = await signInHere(email, password);
  if (signedIn.error) {
    return { error: "Your account is ready, but signing in didn't work. Go to Sign in and try there.", notInvited: false, email: typed };
  }
  redirect("/");
}
