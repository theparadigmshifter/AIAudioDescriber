import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, Upload, Users, Wand2, Headphones, FileDown } from "lucide-react";

import { t as tx } from "@/i18n";
/**
 * The home page's centerpiece: a short, self-playing tour of the workflow.
 * Pictures are drawn with plain shapes (no video file to load), it pauses on
 * hover or focus, and it doesn't move by itself for people who ask for reduced motion.
 */
const SLIDE_MS = 5500;

type Slide = { icon: typeof Upload; title: string; body: string; art: () => JSX.Element };

const Bar = ({ className = "", style }: { className?: string; style?: React.CSSProperties }) => (
  <div className={`h-7 rounded-md ${className}`} style={style} />
);

/** Built when drawn, so the texts follow the chosen language. */
const makeSlides = (): Slide[] => [
  {
    icon: Upload,
    title: tx("Upload your video"),
    body: tx("Add a video, and if you have one, its captions (.srt) or a Premiere text transcript (.txt)."),
    art: () => (
      <div className="flex h-full items-center justify-center gap-4">
        <div className="tour-pop flex h-28 w-40 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
          <div className="h-0 w-0 border-y-[14px] border-l-[22px] border-y-transparent border-l-white/80" />
        </div>
        <div className="tour-pop tour-delay-1 rounded-lg bg-white/90 px-3 py-2 font-mono text-[11px] leading-4 text-brand-ink shadow">
          00:00:12,400 → 00:00:14,900<br />{tx("Now click here…")}
        </div>
      </div>
    ),
  },
  {
    icon: Users,
    title: tx("Transcribe and name the cast"),
    body: tx("NarrateCue finds who speaks when. Name each person from a picture in the video."),
    art: () => (
      <div className="flex h-full items-center justify-center gap-5">
        {["Maya", "Leo", "Ana"].map((n, i) => (
          <div key={n} className={`tour-pop tour-delay-${i} flex flex-col items-center gap-2`}>
            <div className="h-16 w-16 rounded-full ring-4 ring-white/30" style={{ background: ["#23bde0", "#f4af14", "#8dc640"][i] }} />
            <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-medium text-brand-ink">{n}</span>
          </div>
        ))}
      </div>
    ),
  },
  {
    icon: Wand2,
    title: tx("AI drafts a line for each gap"),
    body: tx("Descriptions go in the pauses between dialogue, written to the Netflix style guide."),
    art: () => (
      <div className="flex h-full flex-col justify-center gap-3 px-6">
        <div className="flex gap-2">
          <Bar className="w-2/5 bg-brand-cyan/80" />
          <div className="w-1/5" />
          <Bar className="w-2/5 bg-brand-cyan/80" />
        </div>
        <div className="flex gap-2">
          <div className="w-2/5" />
          <div className="tour-grow w-1/5 overflow-hidden rounded-md bg-brand-orange" style={{ height: 28 }} />
        </div>
        <p className="tour-pop tour-delay-2 text-center text-sm italic text-white">{tx("“She slides the key under the door.”")}</p>
      </div>
    ),
  },
  {
    icon: Headphones,
    title: tx("Review, listen and approve"),
    body: tx("Edit any line, hear it read aloud and check it fits. Nothing ships until you approve it."),
    art: () => (
      <div className="flex h-full items-center justify-center">
        <div className="tour-pop w-64 rounded-xl bg-white p-3 text-left shadow-lg">
          <div className="text-[11px] font-semibold text-brand-blue-strong">{tx("Gap 02:14 → 02:19 · 5.0 s")}</div>
          <div className="mt-2 rounded border-2 border-brand-orange px-2 py-1.5 text-xs text-brand-ink">{tx("Maya pockets the map and climbs into the truck.")}</div>
          <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-green-700">
            <span className="tour-pop tour-delay-1 inline-block h-3 w-3 rounded-full bg-green-600" /> {tx("Fits: 3.6 s of 5.0 s")}
          </div>
          <div className="mt-2 flex gap-2">
            <span className="rounded bg-gray-100 px-2 py-1 text-[11px] font-medium">{tx("Listen")}</span>
            <span className="tour-pulse rounded bg-brand-orange px-2 py-1 text-[11px] font-medium text-white">{tx("Approve")}</span>
          </div>
        </div>
      </div>
    ),
  },
  {
    icon: FileDown,
    title: tx("Export your script"),
    body: tx("Download the approved script and caption files for finishing."),
    art: () => (
      <div className="flex h-full items-center justify-center gap-3">
        {["Script", ".srt", ".txt"].map((t, i) => (
          <div key={t} className={`tour-pop tour-delay-${i} flex h-24 w-20 flex-col items-center justify-end rounded-lg bg-white/90 pb-2 shadow`}>
            <div className="mb-auto mt-3 w-12 space-y-1.5">
              <div className="h-1.5 rounded bg-gray-300" /><div className="h-1.5 rounded bg-gray-300" /><div className="h-1.5 w-2/3 rounded bg-gray-300" />
            </div>
            <span className="text-xs font-semibold text-brand-ink">{t}</span>
          </div>
        ))}
      </div>
    ),
  },
];

export function IntroTour() {
  const SLIDES = makeSlides();
  const [index, setIndex] = useState(0);
  const reduced = useRef(typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const [playing, setPlaying] = useState(!reduced.current);
  const [hovered, setHovered] = useState(false);
  const running = playing && !hovered;

  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % SLIDES.length), SLIDE_MS);
    return () => clearTimeout(t);
  }, [running, index]);

  const go = (d: number) => setIndex((i) => (i + d + SLIDES.length) % SLIDES.length);
  const slide = SLIDES[index];
  const Icon = slide.icon;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={tx("How NarrateCue works")}
      className="relative flex h-full flex-col overflow-hidden rounded-2xl bg-brand-night text-white shadow-lg"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(1);
        if (e.key === "ArrowLeft") go(-1);
      }}
    >
      {/* Soft brand glow behind the picture */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-cyan/25 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -left-16 h-72 w-72 rounded-full bg-brand-orange/25 blur-3xl" />

      <div key={index} className="tour-fade relative h-48 sm:h-56" aria-hidden="true">
        {slide.art()}
      </div>

      <div className="relative flex flex-1 flex-col px-6 pb-5">
        <div aria-live={running ? "off" : "polite"} key={`t${index}`} className="tour-fade">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-cyan">
            <Icon className="h-4 w-4" aria-hidden="true" /> {tx("Step {{n}} of {{total}}", { n: index + 1, total: SLIDES.length })}
          </div>
          <h3 className="mt-1 text-xl font-semibold">{slide.title}</h3>
          <p className="mt-1 text-sm text-white/80">{slide.body}</p>
        </div>

        <div className="mt-auto flex items-center gap-3 pt-4">
          <button type="button" onClick={() => go(-1)} className="rounded-full p-1.5 text-white/80 hover:bg-white/10 hover:text-white" aria-label={tx("Previous step")}>
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => setPlaying((p) => !p)} className="rounded-full p-1.5 text-white/80 hover:bg-white/10 hover:text-white" aria-label={playing ? tx("Pause tour") : tx("Play tour")}>
            {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          </button>
          <button type="button" onClick={() => go(1)} className="rounded-full p-1.5 text-white/80 hover:bg-white/10 hover:text-white" aria-label={tx("Next step")}>
            <ChevronRight className="h-5 w-5" />
          </button>
          <div className="ml-auto flex gap-1.5">
            {SLIDES.map((s, i) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={tx("Step {{v0}}: {{title}}", { v0: i + 1, title: s.title })}
                aria-current={i === index ? "step" : undefined}
                className="relative h-1.5 w-8 overflow-hidden rounded-full bg-white/20"
              >
                {i < index && <span className="absolute inset-0 bg-white/70" />}
                {i === index && (
                  <span
                    className={`absolute inset-y-0 left-0 bg-brand-cyan ${running ? "tour-progress" : "w-full"}`}
                    style={running ? { animationDuration: `${SLIDE_MS}ms` } : undefined}
                  />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
