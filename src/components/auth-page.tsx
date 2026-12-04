import { BrandHeader } from "./brand-logo";

// The frame for the sign-in and Create account pages (step 3c): one centred
// column on every screen. The logo, name and tagline (brand-logo.tsx), then
// the page's own line (intro) and its form.
export function AuthPage({ intro, children }: { intro: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[25rem] flex-col justify-center px-4 py-10">
      <BrandHeader />
      <p className="mt-9 mb-5 text-center">{intro}</p>
      {children}
    </main>
  );
}
