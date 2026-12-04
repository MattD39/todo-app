import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Create account · To-Do" };

export default function SignUpPage() {
  return (
    <AuthPage intro="Create your account. To-Do is invite-only for now.">
      <SignUpForm />
    </AuthPage>
  );
}
