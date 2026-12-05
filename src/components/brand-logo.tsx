// The top of the sign-in and Create account pages: the Donely logo, the app's
// name (the page's heading) and its tagline.
//
// The logo is the same drawing as the home-screen icon (app-icon-art.tsx), in
// the same colours in light and dark mode: a white chat bubble on the app's
// green.
//
// Sizes are in rem, so on a computer (18 px base, step 3b) everything is a
// little bigger than on a phone (16 px base), in proportion.

import { LogoSvg } from "./app-icon-art";

const NAME = "Donely";
const TAGLINE = "From to-do to done";

export function BrandHeader() {
  return (
    <div className="flex flex-col items-center text-center">
      <LogoSvg variant="full" size="4rem" />
      <h1 className="mt-4 font-display text-[2.5rem] leading-none font-bold tracking-tight">{NAME}</h1>
      <p className="mt-2 text-muted">{TAGLINE}</p>
    </div>
  );
}
