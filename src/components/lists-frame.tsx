"use client";

import { usePathname } from "next/navigation";
import { Suspense, useLayoutEffect, useRef, type RefObject } from "react";
import { ToastBubble, ShowToast, useToastState } from "./toast";
import { useVisibleScreenFrame } from "./use-visible-screen-frame";

// The Lists screens' outer box (the Lists screen and each list's page), used
// by src/app/lists/layout.tsx. Like Chat, the page itself doesn't scroll:
// this box is sized to the part of the screen you can see (above the iPhone
// keyboard when it's up), and the list scrolls inside it.
//
// Why: found on the iPhone in Lists step 2c. With the keyboard up, scrolling
// a list made the tab bar float up mid-screen and the pinned Add box slide
// off the top, and a list only a little taller than the screen scrolled in
// jerks (the page scrolling and the phone sliding its view fought each
// other). Inside this box there's only one thing that scrolls.
//
// It also holds the message at the bottom ("Deleted Groceries · Undo"),
// which stays while you move between Lists and a list. It sits just above
// the tab bar, or just above the keyboard while you're typing (globals.css).
// The scrolling part is marked data-scroll-frame, so the glow after adding an
// item scrolls it instead of the page (added-glow.ts).
export function ListsFrame({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { current, show, hide } = useToastState();
  useVisibleScreenFrame(ref);

  return (
    <ShowToast value={show}>
      <div ref={ref} className="fixed inset-x-0 top-0 h-dvh">
        <div ref={scrollRef} data-scroll-frame="" className="h-full overflow-y-auto overscroll-contain">
          {children}
        </div>
        {/* It reads the address, which for a list (/lists/<id>) is only known
            when someone opens it, so it waits inside its own Suspense: the
            rest of this box can still be prepared ahead of time (Next.js
            refuses otherwise: "usePathname() outside of Suspense"). */}
        <Suspense fallback={null}>
          <StartAtTop scrollRef={scrollRef} />
        </Suspense>
        <ToastBubble current={current} hide={hide} placement="lists-toast absolute" />
      </div>
    </ShowToast>
  );
}

// The Lists screen and every list share the scrolling box, so moving to
// another one starts it at the top (the page used to do that by itself).
// Shows nothing.
function StartAtTop({ scrollRef }: { scrollRef: RefObject<HTMLDivElement | null> }) {
  const pathname = usePathname();
  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [pathname, scrollRef]);
  return null;
}
