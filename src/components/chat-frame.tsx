"use client";

import { useRef } from "react";
import { useVisibleScreenFrame } from "./use-visible-screen-frame";

// The Chat screen's outer box. Unlike the other tabs, Chat doesn't scroll the
// whole page: it's a fixed column (header at the top, the messages scrolling
// in the middle, the message bar at the bottom).
//
// Why: on iPhone the keyboard slides over the page without making it smaller,
// so the phone pushes the whole page up to show the message box, and the
// header and first messages go off the top. Instead, this keeps the column
// sized to the part of the screen you can see, so the keyboard just makes the
// messages area shorter. While the keyboard is up, the tab bar is hidden too
// (globals.css, using the `data-keyboard` mark). The sizing and the mark come
// from use-visible-screen-frame.ts, shared with the Lists screens.
export function ChatFrame({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);

  useVisibleScreenFrame(ref);

  return (
    <main
      ref={ref}
      className="chat-frame fixed inset-x-0 top-0 mx-auto flex h-dvh w-full max-w-[40rem] flex-col px-4 pt-[env(safe-area-inset-top,0px)]"
    >
      {children}
    </main>
  );
}
