"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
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
//
// At the end of the scrolling part there's an empty space sized so the last
// item sits just above the tab bar, or just above the keyboard while you're
// typing, with the same gap as between the Add box and the first item
// (useBottomRoom below).
export function ListsFrame({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<HTMLDivElement>(null);
  const { current, show, hide } = useToastState();
  useVisibleScreenFrame(ref);
  useBottomRoom(scrollRef, roomRef);

  return (
    <ShowToast value={show}>
      <div ref={ref} className="fixed inset-x-0 top-0 h-dvh">
        <div ref={scrollRef} data-scroll-frame="" className="h-full overflow-y-auto overscroll-contain">
          {children}
          <div ref={roomRef} aria-hidden />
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

// The gap under the last item: the same as between the Add box and the first
// item (the header's 10px bottom padding + the list's 12px top margin).
const BOTTOM_GAP = 22;

// Sizes the empty space at the end of the list by measuring, rather than
// guessing the tab bar's height: however much of the scrolling box the tab
// bar actually covers (its buttons plus, on iPhone, the home-bar area), plus
// the gap. While the keyboard is up the tab bar is hidden and the box ends at
// the keyboard, so it's just the gap. Measured again whenever something that
// could change it happens: the box resizing (keyboard, turning the phone),
// the keyboard mark, or the page changing (moving to another list).
// (Found Dec 1: a fixed-size space left the last item under the tab bar.)
function useBottomRoom(scrollRef: RefObject<HTMLDivElement | null>, roomRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const scroller = scrollRef.current;
    const room = roomRef.current;
    if (!scroller || !room) return;

    const measure = () => {
      // The tab bar on the screen showing now (screens you've left stay in the
      // page, hidden; a hidden tab bar has no size).
      const bar = [...scroller.querySelectorAll<HTMLElement>("[data-tab-bar]")].find(
        (el) => el.getClientRects().length > 0,
      );
      const covered = bar
        ? Math.max(0, scroller.getBoundingClientRect().bottom - bar.getBoundingClientRect().top)
        : 0;
      const height = `${Math.ceil(covered) + BOTTOM_GAP}px`;
      if (room.style.height !== height) room.style.height = height;
    };

    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(scroller);
    // A new screen (with its own tab bar) or the list changing.
    const changed = new MutationObserver(measure);
    changed.observe(scroller, { childList: true, subtree: true });
    // The keyboard mark (hides or shows the tab bar).
    const keyboard = new MutationObserver(measure);
    keyboard.observe(document.documentElement, { attributes: true, attributeFilter: ["data-keyboard"] });
    return () => {
      resized.disconnect();
      changed.disconnect();
      keyboard.disconnect();
    };
  }, [scrollRef, roomRef]);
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
