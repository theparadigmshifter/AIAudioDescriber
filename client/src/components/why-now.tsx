/**
 * Home page: why audio description is urgent now, and why NarrateCue.
 * Dates live in shared/regulation.ts; the countdown updates itself each day.
 */
import { CalendarClock, Captions, UserCheck, FileDown } from "lucide-react";
import { DEADLINES, REGULATION_SOURCES, daysUntil } from "@shared/regulation";
import { formatLocale } from "@/i18n";
import { t as tx } from "@/i18n";

const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(formatLocale(), { month: "long", day: "numeric", year: "numeric" });
};

export function WhyNow() {
  const days = daysUntil(DEADLINES.adaTitleIILarge);
  const dates = [
    {
      iso: DEADLINES.fccMarkets130,
      text: tx("FCC rules reach 10 more TV markets (121–130): covered network affiliates must air 87.5 hours of described programming per quarter."),
      impact: tx("Shows delivered to these stations need an AD track to count toward that quota."),
    },
    {
      iso: DEADLINES.adaTitleIILarge,
      text: tx("ADA Title II: state and local governments serving 50,000+ people, including public universities, must meet WCAG 2.1 AA,"),
      strong: tx("which requires audio description for recorded video."),
      impact: tx("Any recorded video they publish without description puts them out of compliance: it gets described or comes down."),
    },
    {
      iso: DEADLINES.adaTitleIISmall,
      text: tx("The same rule for smaller governments and special districts."),
      impact: tx("One more year, the same backlog: their video libraries need description too."),
    },
  ];
  const points = [
    { Icon: Captions, title: tx("Start from your captions"), body: tx("Bring the SRT or Premiere transcript you already deliver. No new intake process.") },
    { Icon: UserCheck, title: tx("Your writers approve every line"), body: tx("AI drafts to the Netflix style guide; your team edits, listens, approves and locks each line.") },
    { Icon: FileDown, title: tx("Deliverables ready today"), body: tx("Description SRT, WebVTT for web players, the script, and voice-over files for your mix.") },
  ];
  return (
    <section aria-labelledby="why-now-heading" className="rounded-2xl bg-brand-night p-6 sm:p-8 text-white shadow-sm">
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-yellow">{tx("Why now")}</p>
          <h2 id="why-now-heading" className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight">
            {tx("The deadlines are fixed. The backlog isn't described yet.")}
          </h2>
          <div className="mt-5 inline-flex items-baseline gap-3 rounded-xl bg-white px-5 py-4 text-brand-night" role="note">
            <span className="text-5xl font-bold text-brand-orange-strong tabular-nums">{days > 0 ? days : 0}</span>
            <span className="text-sm leading-tight">
              {days > 0
                ? tx("days until the first ADA Title II deadline, {{date}}", { date: longDate(DEADLINES.adaTitleIILarge) })
                : tx("The first ADA Title II deadline has passed ({{date}}). Agencies that missed it are catching up now.", { date: longDate(DEADLINES.adaTitleIILarge) })}
            </span>
          </div>
        </div>
        <ol className="lg:col-span-3 space-y-3" aria-label={tx("Key dates")}>
          {dates.map((d) => (
            <li key={d.iso} className="flex gap-3 rounded-xl bg-white/10 p-3 text-sm">
              <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-brand-yellow" aria-hidden="true" />
              <span><b className="block text-white">{longDate(d.iso)}</b><span className="text-white/85">{d.text}{d.strong && <strong className="mt-1 block text-lg font-extrabold leading-snug text-brand-cyan">{d.strong}</strong>}</span><span className="mt-1.5 block text-brand-yellow"><b>{tx("What it means:")}</b> {d.impact}</span></span>
            </li>
          ))}
        </ol>
      </div>
      <ul className="mt-6 grid gap-3 sm:grid-cols-3">
        {points.map(({ Icon, title, body }) => (
          <li key={title} className="rounded-xl bg-white p-4 text-brand-night">
            <Icon className="h-6 w-6 text-brand-blue-strong" aria-hidden="true" />
            <p className="mt-2 font-semibold">{title}</p>
            <p className="mt-1 text-sm text-gray-700">{body}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-white/70">{tx("Sources:")} {REGULATION_SOURCES} {tx("Not legal advice.")}</p>
    </section>
  );
}
