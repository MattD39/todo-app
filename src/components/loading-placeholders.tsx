// Grey placeholder rows shown while a screen loads (step 2d-2), shaped like
// the screen that's coming, so it doesn't look empty and nothing jumps much
// when the real content arrives. Used by ScreenLoading in screen.tsx.
//
// They fade in only if loading takes longer than about 0.3 s (the
// loading-fade class in globals.css): with the server kept awake, most
// screens arrive sooner, and grey rows shown for a moment would be a flash
// of their own. No shimmer: they sit still.
//
// Drawn in the app's own colours (line, surface), so they work in light and
// dark mode. Purely decoration: hidden from screen readers.

// One grey bar. Sizes in rem, like the real text it stands in for.
function Bar({ className }: { className: string }) {
  return <span className={`block rounded-full bg-line ${className}`} />;
}

// The grey stand-in for the header's counts line ("3 due today · …").
export function StatsPlaceholder() {
  return (
    <span aria-hidden className="loading-fade flex h-[1.34rem] items-center">
      <Bar className="h-[0.7rem] w-44" />
    </span>
  );
}

const TITLE_WIDTHS = ["w-[62%]", "w-[44%]", "w-[70%]", "w-[52%]"];

// Today, Upcoming, Done and the Calendar's day: a section label, then a box
// of rows, each with a tick circle, a title line and a details line (the
// same spacing as task-list.tsx).
export function TaskRowsPlaceholder({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-hidden className="loading-fade mt-[1.125rem]">
      <div className="mb-2 flex h-[1.07rem] items-center">
        <Bar className="h-[0.6rem] w-24" />
      </div>
      <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
        {TITLE_WIDTHS.slice(0, rows).map((width) => (
          <div key={width} className="flex items-start gap-3 border-t border-line px-3.5 py-3 first:border-t-0">
            <span className="mt-px size-[1.625rem] flex-none rounded-full border-2 border-line" />
            <div className="min-w-0 flex-1">
              <div className="flex h-[1.45rem] items-center">
                <Bar className={`h-[0.85rem] ${width}`} />
              </div>
              <div className="mt-[0.1875rem] flex h-[1.19rem] items-center">
                <Bar className="h-[0.65rem] w-[28%]" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// The Calendar: the month box (roughly its height), then the day's tasks.
export function CalendarPlaceholder() {
  return (
    <div aria-hidden className="loading-fade">
      <div className="mt-4 aspect-[1/0.92] rounded-[14px] border border-line bg-surface p-3">
        <Bar className="mt-1.5 h-[0.9rem] w-32" />
      </div>
      <TaskRowsPlaceholder rows={2} />
    </div>
  );
}

// The Lists screen: the New list button, then a box of lists (name on the
// left, "N left" on the right), as in lists.tsx.
export function ListsPlaceholder() {
  return (
    <div aria-hidden className="loading-fade">
      <div className="mt-1 h-[3.05rem] rounded-xl border border-line bg-surface" />
      <div className="mt-4 overflow-hidden rounded-xl border border-line bg-surface">
        {["w-[38%]", "w-[52%]", "w-[30%]"].map((width) => (
          <div key={width} className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
            <Bar className={`h-[0.85rem] ${width}`} />
            <span className="flex-1" />
            <Bar className="h-[0.7rem] w-12" />
          </div>
        ))}
      </div>
    </div>
  );
}

// A list's own page, pinned part: the "← Lists" line and the Add box.
export function ListHeaderPlaceholder() {
  return (
    <div aria-hidden className="loading-fade">
      <div className="-my-1 flex h-11 items-center">
        <Bar className="h-[0.8rem] w-16" />
      </div>
      <div className="mt-2.5 h-[2.875rem] rounded-[10px] border border-line bg-surface" />
    </div>
  );
}

// A list's own page, items: a box of rows, each with a tick circle and a line.
export function ListItemsPlaceholder() {
  return (
    <div aria-hidden className="loading-fade mt-3 overflow-hidden rounded-xl border border-line bg-surface">
      {["w-[34%]", "w-[50%]", "w-[26%]", "w-[42%]"].map((width) => (
        <div key={width} className="flex min-h-13 items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
          <span className="size-[1.375rem] flex-none rounded-full border-2 border-line" />
          <Bar className={`h-[0.85rem] ${width}`} />
        </div>
      ))}
    </div>
  );
}
