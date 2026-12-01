import type { Metadata } from "next";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Create account · To-Do" };

export default function SignUpPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[400px] flex-col justify-center px-4 py-10">
      <h1 className="font-display text-[1.75rem] leading-tight font-bold tracking-tight">To-Do</h1>
      <p className="mt-1 mb-6 text-muted">Create your account. To-Do is invite-only for now.</p>
      <SignUpForm />
    </main>
  );
}
