/**
 * "Subtitles to Netflix rules" (owner, Dec 6, 2026): the dialogue (or dialogue
 * + descriptions) as an SRT shaped to Netflix English: 42 characters per line,
 * 2 lines, reading speed, 5/6 s to 7 s on screen, 2 frames between subtitles.
 * Only line breaks and timing are changed, never words; what still breaks the
 * rules is listed with its time so a person can fix the script line.
 */
import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { saveBlob } from "@/lib/download";
import { formatSrtTime } from "@shared/script";
import type { SubtitleIssue } from "@shared/subtitle-spec";
import { t as tx } from "@/i18n";

type Mode = "dialogue" | "all";
type Audience = "adult" | "children";
interface Result { content: string; count: number; issues: SubtitleIssue[]; fps: number | null }

const clock = (ms: number) => formatSrtTime(ms).slice(0, 8);

function issueText(i: SubtitleIssue): string {
  switch (i.kind) {
    case "too-fast": return tx("Too fast to read: {{v}} characters a second (limit {{l}})", { v: i.value, l: i.limit });
    case "too-short": return tx("Too short on screen: {{v}} s (at least {{l}} s), and no room to stretch it", { v: (i.value / 1000).toFixed(2), l: (i.limit / 1000).toFixed(2) });
    case "too-long": return tx("On screen too long: {{v}} s (at most {{l}} s)", { v: (i.value / 1000).toFixed(1), l: (i.limit / 1000).toFixed(0) });
    case "too-wide": return tx("A line is too long: {{v}} characters (at most {{l}})", { v: i.value, l: i.limit });
    case "too-many-lines": return tx("Too many lines: {{v}} (at most {{l}})", { v: i.value, l: i.limit });
  }
}

export function SubtitleExportDialog({ fileId, fileName, basis, open, onOpenChange }: {
  fileId: number; fileName: string; basis: string; open: boolean; onOpenChange: (o: boolean) => void;
}) {
  const [mode, setMode] = useState<Mode>("dialogue");
  const [audience, setAudience] = useState<Audience>("adult");
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true); setError(null); setResult(null); // never offer the previous choice's file
    fetch(`/api/script/${fileId}/subtitles?profile=netflix-en&mode=${mode}&audience=${audience}&basis=${basis}`, { credentials: "include" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ?? String(r.status)); return d as Result; })
      .then((d) => { if (live) setResult(d); })
      .catch(() => { if (live) setError(tx("Couldn't make the subtitles. Try again.")); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [open, fileId, mode, audience, basis]);

  const download = () => {
    if (!result) return;
    const base = fileName.replace(/\.[^/.]+$/, "") || "script";
    const what = mode === "all" ? "Subtitles with AD" : "Subtitles";
    saveBlob(new Blob([result.content], { type: "text/plain" }), `${base} - ${what} - Netflix EN - DRAFT.srt`);
  };

  const choice = (on: boolean) => `rounded-md border px-3 py-1.5 text-sm ${on ? "border-primary bg-primary/10 font-medium" : "border-gray-300 dark:border-gray-600"}`;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("Subtitles to Netflix rules")}</DialogTitle>
          <DialogDescription>
            {tx("Netflix English: at most 42 characters per line and 2 lines, 5/6 s to 7 s on screen, 2 frames between subtitles. Line breaks and timing are adjusted; words are never changed.")}
          </DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-gray-600 dark:text-gray-400">{tx("What to include")}</legend>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={choice(mode === "dialogue")} aria-pressed={mode === "dialogue"} onClick={() => setMode("dialogue")}>{tx("Dialogue")}</button>
            <button type="button" className={choice(mode === "all")} aria-pressed={mode === "all"} onClick={() => setMode("all")}>{tx("Dialogue + AD")}</button>
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-gray-600 dark:text-gray-400">{tx("Reading speed")}</legend>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={choice(audience === "adult")} aria-pressed={audience === "adult"} onClick={() => setAudience("adult")}>{tx("Adults (20 a second)")}</button>
            <button type="button" className={choice(audience === "children")} aria-pressed={audience === "children"} onClick={() => setAudience("children")}>{tx("Children (17 a second)")}</button>
          </div>
        </fieldset>
        <div aria-live="polite" className="min-h-[3rem]" data-testid="subtitle-check">
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{tx("Checking the subtitles…")}</p>
          ) : error ? (
            <p role="alert" className="text-sm text-red-700">{error}</p>
          ) : result ? (
            <>
              <p className="text-sm">
                {result.issues.length === 0
                  ? tx("{{n}} subtitles, all within the rules.", { n: result.count })
                  : tx("{{n}} subtitles; {{k}} still break the rules. Fix these lines in the script (shorter words or more time), or deliver as is.", { n: result.count, k: result.issues.length })}
              </p>
              {!result.fps && <p className="mt-1 text-xs text-gray-500">{tx("No frame rate set for this project: gaps use 24 frames a second.")}</p>}
              {result.issues.length > 0 && (
                <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-sm" data-testid="subtitle-issues">
                  {result.issues.map((i, n) => (
                    <li key={n} className="rounded border border-amber-300 bg-amber-50 px-2 py-1 dark:border-amber-700 dark:bg-amber-950">
                      <span className="font-mono text-xs">{clock(i.startMs)}</span> {issueText(i)}
                      <div className="truncate text-xs text-gray-600 dark:text-gray-400">{i.text}</div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </div>
        <div className="flex justify-end">
          <Button onClick={download} disabled={!result || loading} data-testid="subtitle-download">
            <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />{tx("Download SRT")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
