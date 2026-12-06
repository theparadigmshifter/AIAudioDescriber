import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { t as tx } from "@/i18n";
/**
 * A row of toolbar buttons that scrolls sideways when the window is too
 * narrow, with a fade and an arrow on the side that has more buttons.
 */
export function ToolbarScroller({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setMore({
      left: el.scrollLeft > 2,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
    });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);

  const scroll = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const before = el.scrollLeft;
    const target = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, before + dir * Math.max(160, (el.clientWidth * 2) / 3)));
    el.scrollTo({ left: target, behavior: "smooth" });
    // Some phone browsers ignore a smooth scroll on a row with a hidden scrollbar: jump instead.
    setTimeout(() => { if (Math.abs(el.scrollLeft - before) < 2) el.scrollLeft = target; }, 350);
  };

  // The arrows sit beside the row, never on top of it, so no button is hidden under them
  // (owner, Dec 6, 2026: on a phone the arrows covered the icons).
  const arrow = "shrink-0 flex h-8 w-8 items-center justify-center rounded-full border bg-white text-gray-700 shadow-sm hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-200";
  return (
    <div className={`flex min-w-0 items-center gap-1 ${className}`}>
      {more.left && (
        <button type="button" onClick={() => scroll(-1)} aria-label={tx("Show earlier toolbar buttons")} className={arrow} data-testid="toolbar-left">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      <div ref={ref} className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex items-center gap-3 w-max ml-auto py-1">{children}</div>
      </div>
      {more.right && (
        <button type="button" onClick={() => scroll(1)} aria-label={tx("Show more toolbar buttons")} title={tx("More buttons")} className={arrow} data-testid="toolbar-right">
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
