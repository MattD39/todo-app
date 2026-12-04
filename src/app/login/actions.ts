"use server";

import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/auth";
import { checkPasswordChange } from "@/lib/invites";
import { removeAllDevices } from "@/lib/push";
import { safeNext } from "@/lib/safe-next";
import { supabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SignInState = { error: string | null; email: string };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const error = await trySignIn(email, password);
  if (error) return { error, email };
  // Back to where you were going (e.g. the "Allow Claude?" page), if it's a
  // page of this app; otherwise Today.
  redirect(safeNext(formData.get("next")) ?? "/");
}

// Signs in without leaving the page: the small sign-in box that opens when a
// Claude feature says you've been signed out. Nothing on screen is lost.
// Returns an error message, or null when signed in.
export async function signInHere(email: unknown, password: unknown): Promise<{ error: string | null }> {
  return { error: await trySignIn(String(email ?? "").trim(), String(password ?? "")) };
}

// Signs in (sets the login cookie). Returns a message to show, or null if it worked.
async function trySignIn(email: string, password: string): Promise<string | null> {
  if (!email || !password) return "Enter your email and password.";

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return null;
  // Supabase uses one message for "no such user" and "wrong password" on purpose,
  // so this doesn't reveal which emails have accounts.
  return error.code === "invalid_credentials"
    ? "That email and password don't match."
    : error.code === "email_not_confirmed"
      ? "Confirm your email first (check your inbox), then try again."
      : error.status === 429
        ? "Too many attempts. Wait a minute and try again."
        : "Couldn't sign in. Check your connection and try again.";
}

// Settings → Change password. Returns a message to show either way.
//
// Supabase lets a signed-in person set a new password WITHOUT typing the old
// one, so this checks the current password itself first: otherwise anyone
// holding an unlocked phone could take the account over. The check signs in
// on a separate, throwaway connection (not this device's cookies, so this
// device's sign-in is untouched) and closes that sign-in straight away.
//
// Then the new password is saved and every OTHER device is signed out (the
// point of the feature: an old password someone else knew stops working
// everywhere). This device stays signed in. Notifications on the other
// devices are left on. Passwords are never logged.
export async function changePassword(
  current: unknown,
  next: unknown,
  confirm: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  const [cur, nw, conf] = [current, next, confirm].map((v) => (typeof v === "string" ? v : ""));
  const problem = checkPasswordChange(cur, nw, conf);
  if (problem) return { ok: false, error: problem };
  if (!user.email)
    return {
      ok: false,
      error: "Couldn't change your password. Try again later.",
    };
  const offline = "Couldn't change your password. Check your connection and try again.";

  // 1. Is the current password right?
  const { url, key } = supabaseConfig();
  const side = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: checkError } = await side.auth.signInWithPassword({
    email: user.email,
    password: cur,
  });
  if (checkError) {
    return {
      ok: false,
      error:
        checkError.code === "invalid_credentials"
          ? "That's not your current password."
          : checkError.status === 429
            ? "Too many attempts. Wait a minute and try again."
            : offline,
    };
  }
  // Close the side sign-in (ends only that one, not this device's).
  await side.auth.signOut({ scope: "local" });

  // 2. Save the new password, on this device's own sign-in.
  const supabase = await createSupabaseServerClient();
  const { error: setError } = await supabase.auth.updateUser({ password: nw });
  if (setError) {
    console.error("Change password failed:", setError.status, setError.code);
    return {
      ok: false,
      error:
        setError.code === "weak_password"
          ? "Supabase says that password is too weak. Try a longer one."
          : setError.code === "same_password"
            ? "Your new password is the same as your current one."
            : offline,
    };
  }

  // 3. Sign out every other device. (Supabase already does this when a
  // password changes; asking again makes sure.) The password IS changed by
  // now, so a failure here isn't reported as "not changed".
  const { error: othersError } = await supabase.auth.signOut({
    scope: "others",
  });
  if (othersError)
    console.error("Signing out other devices after a password change failed:", othersError.status, othersError.code);
  return { ok: true };
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  // "local" signs out only this device. Supabase's default ("global") ends your
  // login on every device, so signing out on the computer would quietly log
  // the phone app out too.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

// "Sign out of all devices" (for a lost phone): ends every login on the
// account, this device included. Supabase stops each login from being
// renewed, but a login pass already handed out stays valid until it runs
// out (up to about an hour), so other devices are locked out by then.
// If Supabase can't be reached, nothing is signed out — so this says so
// and leaves you signed in to try again, instead of pretending it worked.
//
// It also turns notifications off on every device first, so a lost phone
// stops showing your tasks on its lock screen.
export async function signOutEverywhere(): Promise<{ error: string }> {
  const user = await getCurrentUser();
  try {
    await removeAllDevices(user.id);
  } catch (error) {
    console.error("Couldn't turn off notifications before signing out everywhere:", (error as Error).message);
    return { error: "Couldn't sign out your other devices. Check your connection and try again." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) {
    console.error("Sign out of all devices failed:", error.status, error.code);
    return { error: "Couldn't sign out your other devices. Check your connection and try again." };
  }
  redirect("/login");
}
