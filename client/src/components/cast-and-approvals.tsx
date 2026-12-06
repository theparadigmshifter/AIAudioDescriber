/**
 * The approvals bar above the script, and the Cast window.
 *
 * AI drafting stays locked until the cast is approved and, when the
 * transcript's confidence is below the threshold, the script too. This keeps
 * AI spending under the writer's control.
 */
import { useEffect, useState } from "react";
import { friendlyError } from "@shared/friendly-error";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle, AlertTriangle, Users, Plus, Trash2, Play, GitMerge, Undo2, ChevronDown, ChevronRight } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

import { t as tx } from "@/i18n";
interface Character {
  id: string;
  name: string;
  note: string;
  speakerLabel: string | null;
  nameFromMs: number | null;
  pictureMs?: number | null;
}

/** A script line, as the editor gets it (only what the Cast window needs). */
interface CastLine {
  id: number;
  type: "dialog" | "ad";
  startTime: number;
  text: string;
  speaker: string;
}

interface SpeakerFrame {
  atMs: number;
  url: string;
}

export interface Readiness {
  cast: { approved: boolean; count: number };
  script: { score: number | null; threshold: number; needsApproval: boolean; approved: boolean; lowLines: { id: number }[] };
  ready: boolean;
  blockers: string[];
}

export function useReadiness(fileId: string | number | undefined) {
  return useQuery<Readiness>({ queryKey: [`/api/files/${fileId}/readiness`], enabled: !!fileId });
}

/** "1:05" or "65" -> 65000 ms; blank -> null; anything else -> undefined (invalid). */
function parseClock(v: string): number | null | undefined {
  const t = v.trim();
  if (!t) return null;
  const parts = t.split(":").map(Number);
  if (parts.some((p) => !Number.isFinite(p) || p < 0) || parts.length > 3) return undefined;
  const secs = parts.reduce((acc, p) => acc * 60 + p, 0);
  return Math.round(secs * 1000);
}
function formatClock(ms: number | null): string {
  if (ms === null) return "";
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function ApprovalsBar({ fileId, videoSrc, castOpen: castOpenProp, onCastOpenChange }: {
  fileId: string | number;
  videoSrc?: string | null;
  /** Optional: let the page open the Cast window too (e.g. a toolbar button). */
  castOpen?: boolean;
  onCastOpenChange?: (open: boolean) => void;
}) {
  const { data: r } = useReadiness(fileId);
  const [reviewOpen, setReviewOpen] = useState(false);
  const { data: before } = useQuery<{ descriptions: BeforeCast[] }>({ queryKey: [`/api/files/${fileId}/descriptions-before-cast`] });
  const waiting = before?.descriptions.length ?? 0;
  // The Library's Cast button opens the editor with ?cast=1.
  const [castOpenOwn, setCastOpenOwn] = useState(() => new URLSearchParams(window.location.search).get("cast") === "1");
  const castOpen = castOpenProp ?? castOpenOwn;
  const setCastOpen = onCastOpenChange ?? setCastOpenOwn;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  if (!r) return null;

  const approveScript = async () => {
    await apiRequest("POST", `/api/files/${fileId}/approve/script`);
    queryClient.invalidateQueries({ queryKey: [`/api/files/${fileId}/readiness`] });
    toast({ title: tx("Script approved"), description: tx("AI drafting can use this dialogue.") });
  };
  const pct = (n: number) => `${Math.round(n * 100)}%`;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border px-4 py-2 text-sm bg-white dark:bg-gray-800 mb-4">
      <span className="font-medium">{tx("Before AI drafting:")}</span>

      <span className="flex items-center gap-1.5">
        {r.cast.approved ? <CheckCircle className="h-4 w-4 text-green-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
        {tx("Cast")} {r.cast.approved ? tx("approved") : tx("not approved")} ({r.cast.count})
        <Button size="sm" variant="outline" className="h-7 text-xs ml-1" onClick={() => setCastOpen(true)}>
          <Users className="h-3 w-3 mr-1" /> {r.cast.approved ? tx("Edit cast") : tx("Review cast")}
        </Button>
      </span>

      <span className="flex items-center gap-1.5">
        {!r.script.needsApproval || r.script.approved ? <CheckCircle className="h-4 w-4 text-green-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
        {r.script.score === null
          ? tx("Dialogue: from your imported script, so no accuracy check needed")
          : tx("Transcript {{v0}} sure (needs {{v1}})", { v0: pct(r.script.score), v1: pct(r.script.threshold) })}
        {r.script.lowLines.length > 0 && tx(", {{length}} line{{v1}} to check", { length: r.script.lowLines.length, v1: r.script.lowLines.length === 1 ? "" : "s" })}
        {r.script.needsApproval && !r.script.approved && (
          <Button size="sm" className="h-7 text-xs ml-1" onClick={approveScript} title={tx("Approve once you've read the dialogue and fixed the flagged lines.")}>
            {tx("Approve script")}
          </Button>
        )}
        {r.script.needsApproval && r.script.approved && tx(" (approved)")}
      </span>

      {r.cast.approved && waiting > 0 && (
        <Button size="sm" variant="outline" className="h-7 text-xs border-amber-400 text-amber-800" onClick={() => setReviewOpen(true)}
          title={tx("These descriptions were written before the cast last changed. Get fresh drafts to compare, or keep them.")}>
          {waiting} {tx("description")}{waiting === 1 ? "" : "s"} {tx("written before the cast changed: review")}
        </Button>
      )}

      <span className={`ml-auto font-medium ${r.ready ? "text-green-700" : "text-amber-700"}`}>
        {r.ready ? tx("AI drafting unlocked") : tx("AI drafting locked")}
      </span>

      <CastDialog fileId={fileId} open={castOpen} onOpenChange={setCastOpen} videoSrc={videoSrc ?? null}
        onApproved={() => setReviewOpen(true)} />
      <ReviewBeforeCastDialog fileId={fileId} open={reviewOpen && waiting > 0} onOpenChange={setReviewOpen} items={before?.descriptions ?? []} />
    </div>
  );
}

interface BeforeCast {
  id: number;
  startMs: number;
  endMs: number;
  description: string;
}

type Row = Character & { from: string };

/** A short clip around `atMs`, played inline where the picture was. */
function MomentPlayer({ src, atMs, onDone }: { src: string; atMs: number; onDone: () => void }) {
  return (
    <video
      src={src}
      autoPlay
      className="w-[150px] h-[84px] rounded border bg-black object-contain"
      onLoadedMetadata={(e) => { e.currentTarget.currentTime = Math.max(0, atMs - 2000) / 1000; }}
      onTimeUpdate={(e) => { if (e.currentTarget.currentTime * 1000 >= atMs + 3000) { e.currentTarget.pause(); onDone(); } }}
      onEnded={onDone}
      onError={onDone}
      aria-label={tx("Video around {{v0}}", { v0: formatClock(atMs) })}
    />
  );
}

/** The chosen picture large (click to play that moment), the choices small underneath. */
function SpeakerPictures({ frames, loading, chosenMs, name, videoSrc, onChoose }: {
  frames: SpeakerFrame[];
  loading: boolean;
  chosenMs: number | null;
  name: string;
  videoSrc: string | null;
  onChoose: (ms: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  if (loading) return <div className="h-[84px] w-[150px] rounded bg-gray-100 animate-pulse" aria-label={tx("Loading pictures")} />;
  if (!frames.length) return <div className="h-[84px] w-[150px] rounded bg-gray-100 text-[11px] text-gray-500 flex items-center justify-center text-center p-1">{tx("No picture (no spoken lines)")}</div>;
  const chosen = frames.find((f) => f.atMs === chosenMs) ?? frames[0];
  return (
    <div>
      {playing && videoSrc ? (
        <MomentPlayer src={videoSrc} atMs={chosen.atMs} onDone={() => setPlaying(false)} />
      ) : (
        <button type="button" className="relative block group" onClick={() => videoSrc && setPlaying(true)} disabled={!videoSrc}
          title={videoSrc ? tx("Play a few seconds around {{v0}}", { v0: formatClock(chosen.atMs) }) : undefined}>
          <img src={chosen.url} alt={tx("{{name}} at {{v1}}", { name, v1: formatClock(chosen.atMs) })} className="w-[150px] h-[84px] object-cover rounded border" />
          {videoSrc && (
            <span className="absolute inset-0 flex items-center justify-center opacity-80 group-hover:opacity-100">
              <span className="rounded-full bg-black/60 p-1.5"><Play className="h-4 w-4 text-white" aria-hidden="true" /></span>
            </span>
          )}
        </button>
      )}
      {frames.length > 1 && (
        <div className="flex gap-1 mt-1" role="group" aria-label={tx("Choose a picture of {{name}}", { name })}>
          {frames.map((f) => (
            <button
              key={f.atMs}
              type="button"
              onClick={() => { setPlaying(false); onChoose(f.atMs); }}
              aria-pressed={f.atMs === chosen.atMs}
              title={tx("Picture from {{v0}}", { v0: formatClock(f.atMs) })}
              className={`rounded overflow-hidden border-2 ${f.atMs === chosen.atMs ? "border-brand-blue" : "border-transparent opacity-70 hover:opacity-100"}`}
            >
              <img src={f.url} alt={tx("From {{v0}}", { v0: formatClock(f.atMs) })} className="w-[46px] h-[26px] object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CastDialog({ fileId, open, onOpenChange, videoSrc, onApproved }: {
  fileId: string | number;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  videoSrc: string | null;
  onApproved: () => void;
}) {
  const { data } = useQuery<{ characters: Character[]; lineCounts?: Record<string, number> }>({ queryKey: [`/api/files/${fileId}/characters`], enabled: open });
  // Pictures from moments each person speaks (made the first time, a few seconds).
  const { data: frameData, isLoading: framesLoading } = useQuery<{ frames: Record<string, SpeakerFrame[]> }>({
    queryKey: [`/api/files/${fileId}/speaker-frames`],
    enabled: open,
    staleTime: Infinity,
  });
  const [rows, setRows] = useState<Row[]>([]);
  /** Characters merged into another, applied on Save: from id -> into id. */
  const [merges, setMerges] = useState<Record<string, string>>({});
  /** Asked when a name is typed that another character already has. */
  const [askMerge, setAskMerge] = useState<{ from: string; into: string } | null>(null);
  const [saving, setSaving] = useState(false);
  /** Dialogue lines given to another character, applied on Save: line id -> character id. */
  const [moves, setMoves] = useState<Record<number, string>>({});
  /** The card whose lines are listed. */
  const [linesFor, setLinesFor] = useState<string | null>(null);
  const { data: script } = useQuery<{ segments: CastLine[] }>({ queryKey: [`/api/script/${fileId}`], enabled: open });
  const queryClient = useQueryClient();
  const { toast } = useToast();

  useEffect(() => {
    if (open && data) {
      setRows(data.characters.map((c) => ({ ...c, from: formatClock(c.nameFromMs) })));
      setMerges({});
      setMoves({});
      setLinesFor(null);
    }
  }, [open, data]);

  const original = (id: string) => data?.characters.find((c) => c.id === id);
  const update = (id: string, patch: Partial<Row>) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const active = rows.filter((r) => !merges[r.id]);
  const nameOf = (id: string) => rows.find((r) => r.id === id)?.name || "that character";

  /** Another (not merged) character already called `name`? */
  const sameName = (id: string, name: string) =>
    active.find((r) => r.id !== id && name.trim() && r.name.trim().toLowerCase() === name.trim().toLowerCase());

  const checkName = (id: string) => {
    const r = rows.find((x) => x.id === id);
    const other = r && sameName(id, r.name);
    if (other) setAskMerge({ from: id, into: other.id });
  };

  const merge = (from: string, into: string) => {
    // The merged card goes back to its old name (it no longer exists on its own); its look fills an empty one.
    const old = original(from);
    setRows((prev) => prev.map((r) => {
      if (r.id === from && old) return { ...r, name: old.name };
      if (r.id === into && !r.note.trim()) return { ...r, note: prev.find((x) => x.id === from)?.note ?? "" };
      return r;
    }));
    // Anything already merged into `from` now goes to `into`.
    setMerges((m) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(m)) next[k] = v === from ? into : v;
      next[from] = into;
      return next;
    });
  };

  const dialogue = (script?.segments ?? []).filter((l) => l.type === "dialog");
  /** Who says a line before any change in this window (after merges). */
  const savedOwner = (l: CastLine): string | null => {
    let id = data?.characters.find((c) => c.name === l.speaker || (!!c.speakerLabel && c.speakerLabel === l.speaker))?.id ?? null;
    for (let i = 0; id && merges[id] && i < 20; i++) id = merges[id];
    return id;
  };
  const ownerOf = (l: CastLine) => moves[l.id] ?? savedOwner(l);
  const linesOfCard = (id: string) => dialogue.filter((l) => ownerOf(l) === id);
  /** Give a line to a character; "new" starts a new card for it. */
  const moveLine = (lineId: number, to: string) => {
    let target = to;
    if (to === "new") {
      target = `c${Date.now()}`;
      setRows((p) => [...p, { id: target, name: "", note: "", speakerLabel: null, nameFromMs: null, from: "" }]);
    }
    setMoves((m) => ({ ...m, [lineId]: target }));
  };

  const save = async (andApprove: boolean) => {
    const characters: Character[] = [];
    for (const r of active) {
      const dup = sameName(r.id, r.name);
      if (dup) {
        setAskMerge({ from: r.id, into: dup.id });
        return;
      }
      const nameFromMs = parseClock(r.from);
      if (nameFromMs === undefined) {
        toast({ title: tx("{{v0}}: \"name from\" isn't a time", { v0: r.name || "A character" }), description: tx("Use m:ss, e.g. 1:05, or leave it empty."), variant: "destructive" });
        return;
      }
      characters.push({ id: r.id, name: r.name, note: r.note, speakerLabel: r.speakerLabel, nameFromMs, pictureMs: r.pictureMs ?? null });
    }
    // Only characters that existed before can be merged on the server; a new, unsaved one is simply dropped.
    const mergeList = Object.entries(merges).filter(([from]) => original(from)).map(([from, into]) => ({ from, into }));
    setSaving(true);
    try {
      const res = await fetch(`/api/files/${fileId}/characters`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ characters, merges: mergeList }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "Could not save the cast");
      // Lines given to another character: they take that character's (new) name.
      let moved = 0;
      const notMoved: string[] = [];
      for (const l of dialogue) {
        const to = moves[l.id];
        if (!to || to === savedOwner(l)) continue;
        const name = characters.find((c) => c.id === to)?.name;
        if (!name) continue;
        const r = await fetch(`/api/script/${fileId}/segments/${l.id}`, {
          method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ speaker: name }),
        });
        if (r.ok) moved++; else notMoved.push(formatClock(Math.round(l.startTime * 1000)));
      }
      if (notMoved.length) {
        toast({ title: tx("Some lines kept their speaker"), description: tx("Locked or changed lines at {{times}}. Unlock them in the editor, then try again.", { times: notMoved.join(", ") }), variant: "destructive" });
      }
      if (andApprove) await apiRequest("POST", `/api/files/${fileId}/approve/cast`);
      for (const key of [`/api/files/${fileId}/characters`, `/api/files/${fileId}/readiness`, `/api/script/${fileId}`,
        `/api/files/${fileId}/speaker-frames`, `/api/files/${fileId}/descriptions-before-cast`]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast({
        title: andApprove ? tx("Cast saved and approved") : tx("Cast saved"),
        description:
          (out.merged ? `${out.merged} merged. ` : "") +
          (out.relabelledLines ? `${out.relabelledLines} dialogue line(s) now show the new names. ` : "") +
          (moved ? tx("{{n}} line(s) moved to another character.", { n: moved }) + " " : "") +
          (!andApprove && out.approvalWithdrawn ? "The cast changed, so it needs approving again before AI drafting." : ""),
      });
      onOpenChange(false);
      if (andApprove) onApproved();
    } catch (e) {
      toast({ title: tx("Could not save the cast"), description: friendlyError(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const counts = data?.lineCounts ?? {};
  const linesOf = (id: string) => script ? linesOfCard(id).length
    : (counts[id] ?? 0) + Object.entries(merges).filter(([, into]) => into === id).reduce((n, [from]) => n + (counts[from] ?? 0), 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>{tx("Cast")}</DialogTitle>
          <DialogDescription>
            {tx("One card per person. Every AI draft uses these names and looks. Click a picture to play that moment; pick the picture that shows them. If two cards are the same person, merge them (or give them the same name). \"Name from\" is when the programme first gives the name: before that, the AI describes the person instead (Netflix rule).")}{" "}{tx("Click a line count to see those lines and give one to someone else (or to a new character).")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto pr-1">
          {active.map((r) => {
            const mergedHere = Object.entries(merges).filter(([, into]) => into === r.id).map(([from]) => from);
            return (
              <div key={r.id} className="rounded-lg border p-3 flex gap-3" data-testid={`cast-card-${r.id}`}>
                <SpeakerPictures
                  frames={[...(frameData?.frames?.[r.id] ?? []), ...mergedHere.flatMap((f) => frameData?.frames?.[f] ?? [])]}
                  loading={framesLoading}
                  chosenMs={r.pictureMs ?? null}
                  name={r.name || "this character"}
                  videoSrc={videoSrc}
                  onChoose={(ms) => update(r.id, { pictureMs: ms })}
                />
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="flex items-center gap-2">
                    <Input value={r.name} maxLength={60} onChange={(e) => update(r.id, { name: e.target.value })} onBlur={() => checkName(r.id)} aria-label={tx("Name")} />
                    <Button variant="ghost" size="sm" className="h-8 w-8 p-0 shrink-0" onClick={() => setRows((p) => p.filter((x) => x.id !== r.id))} aria-label={tx("Remove {{name}}", { name: r.name })} title={tx("Remove from the cast (their lines keep their label)")}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="text-[11px] text-gray-600">
                    <button type="button" className="inline-flex items-center gap-0.5 underline disabled:no-underline" disabled={!script || linesOf(r.id) === 0}
                      aria-expanded={linesFor === r.id} onClick={() => setLinesFor(linesFor === r.id ? null : r.id)}
                      title={tx("See their lines, and move a line to someone else")}>
                      {linesFor === r.id ? <ChevronDown className="h-3 w-3" aria-hidden="true" /> : <ChevronRight className="h-3 w-3" aria-hidden="true" />}
                      {linesOf(r.id)} {tx("line")}{linesOf(r.id) === 1 ? "" : "s"}
                    </button>
                    {r.speakerLabel && r.speakerLabel !== r.name && <> {tx("· transcript:")} {r.speakerLabel}</>}
                  </div>
                  {linesFor === r.id && (
                    <ul className="max-h-48 overflow-y-auto rounded border bg-gray-50 divide-y text-xs" aria-label={tx("Lines said by {{name}}", { name: r.name || tx("(no name)") })}>
                      {linesOfCard(r.id).map((l) => (
                        <li key={l.id} className="flex items-center gap-2 px-2 py-1">
                          <span className="tabular-nums text-gray-500 shrink-0">{formatClock(Math.round(l.startTime * 1000))}</span>
                          <span className="flex-1 truncate" title={l.text}>{l.text}</span>
                          <select className="h-7 rounded border border-gray-300 text-xs px-1 max-w-[130px] shrink-0" value={r.id}
                            onChange={(e) => moveLine(l.id, e.target.value)} aria-label={tx("Who says this line")}>
                            {active.map((o) => <option key={o.id} value={o.id}>{o.name || tx("(no name)")}</option>)}
                            <option value="new">{tx("New character…")}</option>
                          </select>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Input value={r.note} maxLength={200} placeholder={tx("Looks, e.g. bald, goatee, wire glasses")} onChange={(e) => update(r.id, { note: e.target.value })} aria-label={tx("Looks")} />
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-gray-600 flex items-center gap-1">
                      {tx("Name from")}
                      <Input className="h-8 w-20" value={r.from} placeholder={tx("start")} onChange={(e) => update(r.id, { from: e.target.value })} aria-label={tx("Name from")} />
                    </label>
                    {active.length > 1 && (
                      <select
                        className="h-8 rounded border border-gray-300 text-xs px-1 ml-auto max-w-[160px]"
                        value=""
                        onChange={(e) => e.target.value && setAskMerge({ from: r.id, into: e.target.value })}
                        aria-label={tx("Merge {{name}} into another character", { name: r.name })}
                      >
                        <option value="">{tx("Same person as…")}</option>
                        {active.filter((o) => o.id !== r.id).map((o) => <option key={o.id} value={o.id}>{o.name || tx("(no name)")}</option>)}
                      </select>
                    )}
                  </div>
                  {mergedHere.length > 0 && (
                    <div className="text-[11px] text-gray-700 flex flex-wrap items-center gap-1">
                      <GitMerge className="h-3 w-3" aria-hidden="true" /> {tx("Merging in:")}
                      {mergedHere.map((f) => (
                        <button key={f} type="button" className="underline inline-flex items-center gap-0.5"
                          onClick={() => setMerges((m) => { const n = { ...m }; delete n[f]; return n; })} title={tx("Undo this merge")}>
                          {nameOf(f)} <Undo2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => setRows((p) => [...p, { id: `c${Date.now()}`, name: "", note: "", speakerLabel: null, nameFromMs: null, from: "" }])}
          >
            <Plus className="h-4 w-4 mr-1" /> {tx("Add a character")}
          </Button>
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => save(false)}>{tx("Save")}</Button>
          <Button disabled={saving} onClick={() => save(true)}>{tx("Save and approve")}</Button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={!!askMerge} onOpenChange={(o) => !o && setAskMerge(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx("Same person?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {askMerge && <>{tx("Merge")} <strong>{original(askMerge.from)?.name ?? nameOf(askMerge.from)}</strong> {tx("into")} <strong>{nameOf(askMerge.into)}</strong>{tx("? Their dialogue lines will show")} {nameOf(askMerge.into)}{tx(", and the cast keeps one card. Nothing changes until you click Save; you can undo it before then.")}</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tx("No, keep them separate")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (askMerge) merge(askMerge.from, askMerge.into); setAskMerge(null); }}>{tx("Merge")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

/**
 * Descriptions written before the cast changed: a fresh draft next to each,
 * and the writer chooses. Nothing is replaced without a click.
 */
function ReviewBeforeCastDialog({ fileId, open, onOpenChange, items }: {
  fileId: string | number;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  items: BeforeCast[];
}) {
  const [drafts, setDrafts] = useState<Record<number, string | { error: string } | "loading">>({});
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: [`/api/files/${fileId}/descriptions-before-cast`] });
    queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
  };

  const draft = async (id: number) => {
    setDrafts((d) => ({ ...d, [id]: "loading" }));
    try {
      const res = await fetch(`/api/script/${fileId}/segments/${id}/draft`, { method: "POST" });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "Could not draft");
      setDrafts((d) => ({ ...d, [id]: out.draft.text as string }));
    } catch (e) {
      setDrafts((d) => ({ ...d, [id]: { error: e instanceof Error ? e.message : "Could not draft" } }));
    }
  };
  const draftAll = async () => {
    for (const it of items) if (typeof drafts[it.id] !== "string") await draft(it.id); // skips done and in-progress
  };
  const useNew = async (id: number, text: string) => {
    await apiRequest("PUT", `/api/script/${fileId}/segments/${id}`, { description: text });
    refresh();
  };
  const keep = async (id: number) => {
    await apiRequest("POST", `/api/script/${fileId}/segments/${id}/keep`);
    refresh();
  };
  const keepAll = async () => {
    for (const it of items) await apiRequest("POST", `/api/script/${fileId}/segments/${it.id}/keep`);
    refresh();
    toast({ title: tx("Kept as written"), description: tx("{{length}} description(s) unchanged.", { length: items.length }) });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>{tx("Descriptions written before the cast changed")}</DialogTitle>
          <DialogDescription>
            {tx("These were written with the old names or looks. Get a fresh draft that uses the new cast and choose which to keep. Your text is only replaced when you click \"Use new\". Each fresh draft costs a little AI.")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          {items.map((it) => {
            const d = drafts[it.id];
            const ready = typeof d === "string" && d !== "loading";
            return (
              <div key={it.id} className="rounded border p-3 text-sm" data-testid={`review-${it.id}`}>
                <div className="text-xs text-gray-600 mb-1 font-mono">{formatClock(it.startMs)} → {formatClock(it.endMs)}</div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] font-medium text-gray-600">{tx("Now")}</div>
                    <p>{it.description}</p>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-gray-600">{tx("Fresh draft")}</div>
                    {d === undefined && <p className="text-gray-500">{tx("Not drafted yet.")}</p>}
                    {d === "loading" && <p className="text-gray-500">{tx("Drafting…")}</p>}
                    {ready && <p>{d}</p>}
                    {d && typeof d === "object" && <p className="text-red-700">{d.error}</p>}
                  </div>
                </div>
                <div className="flex gap-2 mt-2">
                  {!ready && <Button size="sm" variant="outline" className="h-7 text-xs" disabled={d === "loading"} onClick={() => draft(it.id)}>{tx("Draft fresh")}</Button>}
                  {ready && <Button size="sm" className="h-7 text-xs" onClick={() => useNew(it.id, d as string)}>{tx("Use new")}</Button>}
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => keep(it.id)}>{tx("Keep as written")}</Button>
                </div>
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={keepAll}>{tx("Keep all as written")}</Button>
          <Button onClick={draftAll}>{tx("Draft fresh for all")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The Cast window opened straight from the Library, without leaving it.
 * Same window as in the editor; after approving, descriptions written before
 * the cast are offered for review here too. Calls onDone when everything closes.
 */
export function LibraryCast({ fileId, onDone }: { fileId: number; onDone: () => void }) {
  const [castOpen, setCastOpen] = useState(true);
  const [reviewOpen, setReviewOpen] = useState(false);
  // The editor's own query: gives the private, time-limited video link for the "play this moment" pictures.
  const { data: script } = useQuery<{ s3Url?: string | null }>({ queryKey: [`/api/script/${fileId}`] });
  const { data: before } = useQuery<{ descriptions: BeforeCast[] }>({ queryKey: [`/api/files/${fileId}/descriptions-before-cast`] });
  const waiting = before?.descriptions.length ?? 0;
  useEffect(() => {
    if (!castOpen && !(reviewOpen && waiting > 0)) onDone();
  }, [castOpen, reviewOpen, waiting, onDone]);
  return (
    <>
      <CastDialog fileId={fileId} open={castOpen} onOpenChange={setCastOpen} videoSrc={script?.s3Url ?? null}
        onApproved={() => setReviewOpen(true)} />
      <ReviewBeforeCastDialog fileId={fileId} open={reviewOpen && waiting > 0} onOpenChange={setReviewOpen} items={before?.descriptions ?? []} />
    </>
  );
}
