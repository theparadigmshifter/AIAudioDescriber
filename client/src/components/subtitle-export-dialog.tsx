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
import { SUBTITLE_LANGUAGES, subtitleProfileFor, type SubtitleIssue, type SubtitleKind } from "@shared/subtitle-spec";
import { t as tx } from "@/i18n";

type Mode = "dialogue" | "all";
type Audience = "adult" | "children";
type Format = "srt" | "scc";
interface BroadcastIssue { rule: string; severity: "block" | "warn"; startMs: number; message: string; values: Record<string, string | number> }
interface Result { content: string; count: number; issues: SubtitleIssue[]; broadcast?: BroadcastIssue[]; fps: number | null }

/** The SCC (CEA-608) check's findings, translated by rule (shared/scc.ts). */
function broadcastText(i: BroadcastIssue): string {
  switch (i.rule) {
    case "starts-late": return tx("Shows {{n}} frames late: not enough time to load it after the previous caption", { n: i.values.frames ?? "?" });
    case "too-wide": return tx("A row is too long for broadcast: {{v}} characters (at most 32)", { v: i.values.value ?? "?" });
    case "too-many-rows": return tx("Too many rows for broadcast (at most 4)");
    case "char-changed": return tx("Some characters are sent as plain ones (for example curly quotes as straight quotes)");
    case "char-dropped": return tx("Some characters can't be shown in broadcast captions and are left out");
    default: return i.message;
  }
}

/** Language names, translated (the list itself is data in shared/subtitle-spec.ts). */
function languageName(code: string): string {
  switch (code) {
    case "en-US": return tx("English (US)");
    case "en-GB": return tx("English (UK)");
    case "es-419": return tx("Spanish (Latin America)");
    case "es-ES": return tx("Spanish (Spain)");
    case "fr-FR": return tx("French (France)");
    case "fr-CA": return tx("French (Canada)");
    case "pt-BR": return tx("Portuguese (Brazil)");
    case "pt-PT": return tx("Portuguese (Portugal)");
    case "de-DE": return tx("German");
    case "it-IT": return tx("Italian");
    default: return SUBTITLE_LANGUAGES.find((l) => l.code === code)?.name ?? code;
  }
}

const LANG_KEY = "nc-subtitle-language";
const savedLanguage = () => { try { return localStorage.getItem(LANG_KEY) ?? "en-US"; } catch { return "en-US"; } };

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
  const [format, setFormat] = useState<Format>("srt");
  const [channel, setChannel] = useState<1 | 2>(1);
  // Rules engine S2 (Dec 8, 2026): the subtitles' language and kind pick the limits; remembered in this browser.
  const [language, setLanguageState] = useState<string>(savedLanguage);
  const setLanguage = (code: string) => { setLanguageState(code); try { localStorage.setItem(LANG_KEY, code); } catch { /* not kept */ } };
  const [kind, setKind] = useState<SubtitleKind>("subtitles");
  const profile = subtitleProfileFor(language, kind);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true); setError(null); setResult(null); // never offer the previous choice's file
    fetch(`/api/script/${fileId}/subtitles?profile=${profile.id}&mode=${mode}&audience=${audience}&basis=${basis}&format=${format}&channel=${channel}`, { credentials: "include" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ?? String(r.status)); return d as Result; })
      .then((d) => { if (live) setResult(d); })
      .catch(() => { if (live) setError(tx("Couldn't make the subtitles. Try again.")); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [open, fileId, mode, audience, basis, format, channel, profile.id]);

  const download = () => {
    if (!result) return;
    const base = fileName.replace(/\.[^/.]+$/, "") || "script";
    const what = mode === "all" ? "Subtitles with AD" : "Subtitles";
    if (format === "scc") saveBlob(new Blob([result.content.replace(/\n/g, "\r\n")], { type: "text/plain" }), `${base} - ${what} - Broadcast CC${channel} - DRAFT.scc`);
    else saveBlob(new Blob([result.content], { type: "text/plain" }), `${base} - ${what} - ${profile.label ?? "Netflix EN"} - DRAFT.srt`);
  };

  const choice = (on: boolean) => `rounded-md border px-3 py-1.5 text-sm ${on ? "border-primary bg-primary/10 font-medium" : "border-gray-300 dark:border-gray-600"}`;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{format === "scc" ? tx("Broadcast captions (SCC)") : tx("Subtitles to Netflix rules")}</DialogTitle>
          <DialogDescription>
            {format === "scc"
              ? tx("CEA-608 pop-on captions for TV: at most 32 characters per row and 2 rows, 29.97 drop-frame timecode. English and Spanish accents included. Line breaks and timing are adjusted; words are never changed.")
              : tx("Netflix {{language}}{{sdh}}: at most {{chars}} characters per line and 2 lines, 5/6 s to 7 s on screen, 2 frames between subtitles. Line breaks and timing are adjusted; words are never changed.", { language: languageName(language), sdh: kind === "sdh" ? " SDH" : "", chars: profile.maxCharsPerLine })}
          </DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-gray-600 dark:text-gray-400">{tx("File type")}</legend>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={choice(format === "srt")} aria-pressed={format === "srt"} onClick={() => setFormat("srt")} data-testid="subtitle-format-srt">{tx("SRT (Netflix)")}</button>
            <button type="button" className={choice(format === "scc")} aria-pressed={format === "scc"} onClick={() => setFormat("scc")} data-testid="subtitle-format-scc">{tx("SCC (broadcast TV)")}</button>
          </div>
        </fieldset>
        {format === "scc" && (
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-gray-600 dark:text-gray-400">{tx("Caption channel")}</legend>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={choice(channel === 1)} aria-pressed={channel === 1} onClick={() => setChannel(1)}>{tx("CC1 (main language)")}</button>
              <button type="button" className={choice(channel === 2)} aria-pressed={channel === 2} onClick={() => setChannel(2)}>{tx("CC2 (second language)")}</button>
            </div>
            <p className="text-xs text-gray-500">{tx("For CC3 (often Spanish), export CC1 and ask the embedding tool to place it on CC3.")}</p>
          </fieldset>
        )}
        {format === "srt" && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs font-medium text-gray-600 dark:text-gray-400">
              {tx("Subtitle language")}
              <select className="h-9 rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                value={language} onChange={(e) => setLanguage(e.target.value)} data-testid="subtitle-language">
                {SUBTITLE_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{languageName(l.code)}</option>)}
              </select>
            </label>
            <fieldset className="space-y-1">
              <legend className="text-xs font-medium text-gray-600 dark:text-gray-400">{tx("Kind")}</legend>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={choice(kind === "subtitles")} aria-pressed={kind === "subtitles"} onClick={() => setKind("subtitles")}>{tx("Subtitles")}</button>
                <button type="button" className={choice(kind === "sdh")} aria-pressed={kind === "sdh"} onClick={() => setKind("sdh")} title={tx("Subtitles for the deaf and hard of hearing")} data-testid="subtitle-kind-sdh">{tx("SDH")}</button>
              </div>
            </fieldset>
            <p className="w-full text-xs text-gray-500">{tx("Pick the language the script is written in: this sets the limits, it doesn't translate.")}</p>
          </div>
        )}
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
            <button type="button" className={choice(audience === "adult")} aria-pressed={audience === "adult"} onClick={() => setAudience("adult")}>{tx("Adults ({{n}} a second)", { n: format === "scc" ? 20 : profile.cps.adult })}</button>
            <button type="button" className={choice(audience === "children")} aria-pressed={audience === "children"} onClick={() => setAudience("children")}>{tx("Children ({{n}} a second)", { n: format === "scc" ? 17 : profile.cps.children })}</button>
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
                {result.issues.length + (result.broadcast?.length ?? 0) === 0
                  ? tx("{{n}} subtitles, all within the rules.", { n: result.count })
                  : tx("{{n}} subtitles; {{k}} still break the rules. Fix these lines in the script (shorter words or more time), or deliver as is.", { n: result.count, k: result.issues.length + (result.broadcast?.length ?? 0) })}
              </p>
              {!result.fps && <p className="mt-1 text-xs text-gray-500">{tx("No frame rate set for this project: gaps use 24 frames a second.")}</p>}
              {(result.broadcast?.length ?? 0) > 0 && (
                <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-sm" data-testid="broadcast-issues">
                  {result.broadcast!.map((i, n) => (
                    <li key={n} className={`rounded border px-2 py-1 ${i.severity === "block" ? "border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-950" : "border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950"}`}>
                      <span className="font-mono text-xs">{clock(i.startMs)}</span> {broadcastText(i)}
                    </li>
                  ))}
                </ul>
              )}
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
            <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />{format === "scc" ? tx("Download SCC") : tx("Download SRT")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
