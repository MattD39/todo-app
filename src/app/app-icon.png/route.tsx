import { ImageResponse } from "next/og";
import { AppIconArt } from "@/components/app-icon-art";

// The full logo as a 512 px PNG, at /app-icon.png: the app manifest's icon
// (src/app/manifest.ts) and the picture on notifications on a computer
// (public/sw.js). The browser tab uses the small logo instead (src/app/icon.tsx).
// Ending in .png keeps it open to signed-out visitors (see src/proxy.ts).
const SIZE = 512;

export function GET() {
  return new ImageResponse(<AppIconArt size={SIZE} rounded />, { width: SIZE, height: SIZE });
}
