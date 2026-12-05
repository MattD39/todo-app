import { ImageResponse } from "next/og";
import { AppIconArt } from "@/components/app-icon-art";

// The browser tab icon: the small logo (bubble with one tick), since the full
// one's list blurs at tab size. 64 px so it stays sharp on high-resolution
// screens. Next.js turns this file into a PNG at /icon and adds the
// <link rel="icon"> tag for us. The full logo for the manifest and
// notifications is at /app-icon.png.
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(<AppIconArt size={size.width} variant="small" rounded />, size);
}
