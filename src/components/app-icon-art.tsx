// The Donely logo, drawn with code so there's no image file to keep in sync.
// The same drawing is used everywhere, in the same colours in light and dark
// mode:
//   - "full": a white chat bubble (tail bottom-left) on the app's green, with
//     a mini list inside: one ticked row and two still to do. Used for the
//     iPhone home-screen icon (src/app/apple-icon.tsx), the manifest and
//     notification icon (src/app/app-icon.png/route.tsx) and the sign-in and
//     Create account pages (brand-logo.tsx).
//   - "small": the same bubble with one bold tick, for the browser tab
//     (src/app/icon.tsx). At 32 px and below the list's rows blur together.
// Everything is drawn on a 100 × 100 grid and scaled to `size`.

export const LOGO_GREEN = "#2e6a44"; // same as --accent in globals.css (light mode)

// The bubble's outline: a rounded box with a tail at the bottom left.
const FULL_BUBBLE =
  "M30 20h40a12 12 0 0 1 12 12v28a12 12 0 0 1-12 12H40l-15 11a1.5 1.5 0 0 1-2.4-1.4L25 72.2A12 12 0 0 1 18 60V32a12 12 0 0 1 12-12z";
// A little bigger in the small version, so it fills a tiny tab icon.
const SMALL_BUBBLE =
  "M28 18h44a12 12 0 0 1 12 12v30a12 12 0 0 1-12 12H40l-16 12a1.5 1.5 0 0 1-2.4-1.4L24 72A12 12 0 0 1 16 60V30a12 12 0 0 1 12-12z";

// `rounded` adds curved corners. Leave it off for the iPhone icon: iOS rounds the
// corners itself, and see-through corners would show up black.
export function LogoSvg({
  variant,
  size,
  rounded = true,
  className,
}: {
  variant: "full" | "small";
  size: number | string;
  rounded?: boolean;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden>
      <rect width="100" height="100" rx={rounded ? 22 : 0} fill={LOGO_GREEN} />
      {variant === "small" ? (
        <>
          <path d={SMALL_BUBBLE} fill="#ffffff" />
          <path
            d="M36 45l9 9 19-19"
            stroke={LOGO_GREEN}
            strokeWidth="9"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <path d={FULL_BUBBLE} fill="#ffffff" />
          {/* Row 1: done (filled circle with a white tick, solid bar). */}
          <circle cx="32" cy="34" r="5.5" fill={LOGO_GREEN} />
          <path
            d="M29.4 34.2l1.9 1.9 3.4-3.6"
            stroke="#ffffff"
            strokeWidth="1.8"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="42" y="31.5" width="30" height="5" rx="2.5" fill={LOGO_GREEN} />
          {/* Rows 2 and 3: still to do (empty circles, fainter bars). */}
          <circle cx="32" cy="47" r="4.6" fill="none" stroke={LOGO_GREEN} strokeWidth="1.8" />
          <rect x="42" y="44.5" width="24" height="5" rx="2.5" fill={LOGO_GREEN} opacity="0.45" />
          <circle cx="32" cy="60" r="4.6" fill="none" stroke={LOGO_GREEN} strokeWidth="1.8" />
          <rect x="42" y="57.5" width="17" height="5" rx="2.5" fill={LOGO_GREEN} opacity="0.45" />
        </>
      )}
    </svg>
  );
}

// The logo as a whole picture, for the icon files (they turn it into a PNG).
export function AppIconArt({
  size,
  variant = "full",
  rounded = false,
}: {
  size: number;
  variant?: "full" | "small";
  rounded?: boolean;
}) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex" }}>
      <LogoSvg variant={variant} size={size} rounded={rounded} />
    </div>
  );
}
