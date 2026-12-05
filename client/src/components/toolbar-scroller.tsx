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

  const scroll = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * Math.max(200, (ref.current.clientWidth * 2) / 3), behavior: "smooth" });

  return (
    <div className={`relative min-w-0 ${className}`}>
      <div ref={ref} className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex items-center gap-3 w-max ml-auto py-1">{children}</div>
      </div>
      {more.left && (
        <button type="button" onClick={() => scroll(-1)} aria-label={tx("Show earlier toolbar buttons")}
          className="absolute left-0 inset-y-0 flex items-center pr-6 pl-1 bg-gradient-to-r from-white via-white/90 to-transparent dark:from-gray-900 dark:via-gray-900/90">
          <span className="rounded-full border bg-white shadow p-1"><ChevronLeft className="h-4 w-4" aria-hidden="true" /></span>
        </button>
      )}
      {more.right && (
        <button type="button" onClick={() => scroll(1)} aria-label={tx("Show more toolbar buttons")} title={tx("More buttons")}
          className="absolute right-0 inset-y-0 flex items-center pl-6 pr-1 bg-gradient-to-l from-white via-white/90 to-transparent dark:from-gray-900 dark:via-gray-900/90">
          <span className="rounded-full border bg-white shadow p-1"><ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
        </button>
      )}
    </div>
  );
}
