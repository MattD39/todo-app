// The top of the sign-in and Create account pages (step 3c): a placeholder
// logo, the app's name (the page's heading) and one line about it.
//
// To swap in a real logo or name later, change only this file: the mark in
// LogoMark, and NAME / TAGLINE below.
//
// The mark uses the same colours as the Add task button (bg-accent with
// text-accent-ink), so it works in light and dark mode: a white tick on dark
// green in light mode; in dark mode the green is lighter and the tick dark,
// exactly as Add task's text goes dark there.
//
// Sizes are in rem, so on a computer (18 px base, step 3b) everything is a
// little bigger than on a phone (16 px base), in proportion.

const NAME = "To-Do";
const TAGLINE = "Your tasks and lists, in one place.";

function LogoMark() {
  return (
    <div aria-hidden className="grid size-16 place-items-center rounded-[1.125rem] bg-accent text-accent-ink">
      {/* The same tick as the app icon (app-icon-art.tsx). */}
      <svg viewBox="0 0 24 24" fill="none" className="size-10">
        <path d="M4.5 12.5l5 5L19.5 7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function BrandHeader() {
  return (
    <div className="flex flex-col items-center text-center">
      <LogoMark />
      <h1 className="mt-4 font-display text-[2.5rem] leading-none font-bold tracking-tight">{NAME}</h1>
      <p className="mt-2 text-muted">{TAGLINE}</p>
    </div>
  );
}
