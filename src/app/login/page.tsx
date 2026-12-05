import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage } from "@/components/auth-page";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Donely" };

export default function LoginPage() {
  return (
    <AuthPage intro="Sign in to see your tasks.">
      {/* The form reads "?next=" from the address, so it waits for the real request. */}
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthPage>
  );
}
