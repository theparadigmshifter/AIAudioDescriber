/**
 * T1: takes of a description line, and the user's pronunciations.
 * Pronunciations change only what the voice reads; the written description
 * is never changed.
 */
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { friendlyError } from "@shared/friendly-error";
import { CheckCircle, AlertTriangle, Play, Trash2, Check, Volume2, Lock } from "lucide-react";
import { pronunciationsIn } from "@shared/pronunciation";

interface Take {
  id: number; number: number; voice: string; baseSpeed: number; speed: number;
  durationMs: number; availableMs: number | null; fits: boolean; text: string; pronunciationsUsed: boolean; createdAt: string;
}

const pct = (x: number) => (Math.abs(x - 1) < 0.005 ? "normal speed" : `${Math.round(Math.abs(x - 1) * 100)}% ${x > 1 ? "faster" : "slower"}`);

/** Plays WAV bytes from a POST. */
export async function playFrom(url: string, body?: unknown): Promise<void> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `The server answered ${res.status}`);
  const src = URL.createObjectURL(await res.blob());
  const audio = new Audio(src);
  audio.onended = () => URL.revokeObjectURL(src);
  await audio.play();
}

export function TakesDialog({ fileId, segmentId, voiceLabel, onClose, lockedTakeId = null, locked = false, onLock }: {
  fileId: string | number; segmentId: number | string | null; voiceLabel: (id: string) => string; onClose: () => void;
  /** The take the final render uses, when the line is locked. */
  lockedTakeId?: number | null; locked?: boolean;
  onLock?: (takeId: number) => void;
}) {
  const { toast } = useToast();
  const { data } = useQuery<{ takes: Take[] }>({
    queryKey: [`/api/script/${fileId}/segments/${segmentId}/takes`], enabled: segmentId !== null,
  });
  const [playing, setPlaying] = useState<number | null>(null);
  const play = async (t: Take) => {
    setPlaying(t.id);
    try {
      await playFrom(`/api/script/${fileId}/takes/${t.id}/play`);
    } catch (e) {
      toast({ title: "Could not play this take", description: friendlyError(e), variant: "destructive" });
    } finally {
      setPlaying(null);
    }
  };
  const takes = data?.takes ?? [];
  return (
    <Dialog open={segmentId !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Takes</DialogTitle>
          <DialogDescription>Every time you click Listen, a take is kept here (newest first). Lock the one the final render should use.</DialogDescription>
        </DialogHeader>
        {takes.length === 0 ? (
          <p className="text-sm text-gray-600">No takes yet. Click Listen to make one.</p>
        ) : (
          <ul className="divide-y text-sm max-h-80 overflow-auto">
            {takes.map((t) => (
              <li key={t.id} className="py-2 flex items-start gap-3">
                <Button size="sm" variant="outline" className="h-7 shrink-0" onClick={() => play(t)} disabled={playing !== null} aria-label={`Play take ${t.number}`}>
                  <Play className="h-3 w-3 mr-1" aria-hidden="true" /> {playing === t.id ? "…" : `#${t.number}`}
                </Button>
                <div className="min-w-0 flex-1">
                  <div className="text-gray-800 truncate" title={t.text}>{t.text}</div>
                  <div className="text-xs text-gray-600 flex flex-wrap gap-x-2 items-center">
                    <span>{voiceLabel(t.voice)}</span>
                    <span>· {pct(t.baseSpeed)}</span>
                    {t.speed > t.baseSpeed + 0.005 && <span>· sped up to fit ({pct(t.speed)})</span>}
                    {t.pronunciationsUsed && <span>· pronunciations used</span>}
                    <span className={`flex items-center gap-1 ${t.fits ? "text-green-700" : "text-amber-700"}`}>
                      · {t.fits ? <CheckCircle className="h-3 w-3" aria-hidden="true" /> : <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                      {(t.durationMs / 1000).toFixed(1)} s{t.availableMs !== null && ` of ${(t.availableMs / 1000).toFixed(1)} s`}
                    </span>
                  </div>
                </div>
                {lockedTakeId === t.id ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-night px-2 py-0.5 text-[11px] font-medium text-white">
                    <Lock className="h-3 w-3" aria-hidden="true" /> Locked
                  </span>
                ) : onLock && !locked ? (
                  <Button size="sm" variant="ghost" className="h-7 shrink-0 text-xs" onClick={() => onLock(t.id)}
                    title="Use this take in the final render. It must read the line as written now." aria-label={`Lock take ${t.number}`}>
                    <Lock className="h-3 w-3 mr-1" aria-hidden="true" /> Lock
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function PronunciationsDialog({ open, startWord, onClose, onAdded, line, onSaveAndListen }: {
  open: boolean; startWord?: string; onClose: () => void; onAdded?: () => void;
  /** The description line it was opened from: its fixes are shown as "used on this line". */
  line?: string;
  /** Opened from a line: close and make a new take with the fixes. */
  onSaveAndListen?: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data } = useQuery<{ pronunciations: { id: number; word: string; sayAs: string }[] }>({ queryKey: ["/api/pronunciations"], enabled: open });
  const [word, setWord] = useState(startWord ?? "");
  const wordBox = useRef<HTMLInputElement>(null);
  const [sayAs, setSayAs] = useState("");
  const [lastStart, setLastStart] = useState(startWord);
  if (startWord !== lastStart) { setLastStart(startWord); setWord(startWord ?? ""); setSayAs(""); }
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/pronunciations"] });
  const add = async () => {
    try {
      const res = await apiRequest("POST", "/api/pronunciations", { word, sayAs });
      const out = await res.json();
      toast({ title: out.replaced ? "Pronunciation updated" : "Pronunciation added", description: `"${word}" will be said as "${sayAs}". The written text stays as it is.` });
      setWord(""); setSayAs(""); refresh(); onAdded?.();
      wordBox.current?.focus(); // ready for the next one (and Esc still closes)
    } catch (e) {
      toast({ title: "Could not add it", description: friendlyError(e), variant: "destructive" });
    }
  };
  const remove = async (id: number) => {
    try { await apiRequest("DELETE", `/api/pronunciations/${id}`); refresh(); }
    catch (e) { toast({ title: "Could not remove it", description: friendlyError(e), variant: "destructive" }); }
  };
  const list = data?.pronunciations ?? [];
  const usedHere = new Set(line ? pronunciationsIn(line, list).map((p) => p.id) : []);
  // Fixes this line uses come first.
  const shown = line ? [...list].sort((a, b) => Number(usedHere.has(b.id)) - Number(usedHere.has(a.id))) : list;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>My pronunciations</DialogTitle>
          <DialogDescription>
            Tell the voice how to say a word or short phrase. Only the audio changes; your written descriptions stay exactly as written.
            Use a phrase when a word can be said two ways, e.g. "bows his head" → "bowz his head" (like "cows"), but "ties two bows" stays.
          </DialogDescription>
        </DialogHeader>
        {line !== undefined && (
          <div className="rounded-md bg-gray-50 px-3 py-2 text-sm">
            <div className="text-[11px] font-medium text-gray-600">This line</div>
            <p className="text-gray-900">{line || <span className="italic text-gray-500">(empty)</span>}</p>
            <p className="mt-1 text-xs text-gray-600">
              {usedHere.size
                ? `${usedHere.size} saved fix${usedHere.size > 1 ? "es apply" : " applies"} to it automatically.`
                : "No saved fix applies yet. Click a saved fix to start from it, or add a new one."}
            </p>
          </div>
        )}
        <form className="flex flex-wrap gap-2 items-end" onSubmit={(e) => { e.preventDefault(); if (word.trim() && sayAs.trim()) add(); }}>
          <label className="text-xs text-gray-700 flex-1 min-w-[10rem]">Written
            <Input ref={wordBox} value={word} onChange={(e) => setWord(e.target.value)} placeholder="bows his head" maxLength={60} />
          </label>
          <label className="text-xs text-gray-700 flex-1 min-w-[10rem]">Say it like
            <Input value={sayAs} onChange={(e) => setSayAs(e.target.value)} placeholder="bowz his head" maxLength={80} />
          </label>
          <Button type="submit" disabled={!word.trim() || !sayAs.trim()}>Add</Button>
        </form>
        {list.length === 0 ? (
          <p className="text-sm text-gray-600">None yet.</p>
        ) : (
          <ul className="divide-y text-sm max-h-60 overflow-auto">
            {shown.map((p) => (
              <li key={p.id} className="py-1.5 flex items-center gap-2">
                <button
                  type="button"
                  className="flex-1 rounded px-1 text-left hover:bg-gray-50 focus-visible:outline focus-visible:outline-2"
                  onClick={() => { setWord(p.word); setSayAs(p.sayAs); wordBox.current?.focus(); }}
                  title="Start from this fix: edit it to match this line, then Add"
                >
                  <b>{p.word}</b> → {p.sayAs}
                </button>
                {usedHere.has(p.id) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-medium text-green-800">
                    <Check className="h-3 w-3" aria-hidden="true" /> Used on this line
                  </span>
                )}
                <Button size="sm" variant="ghost" className="h-7" onClick={() => remove(p.id)} aria-label={`Remove ${p.word}`}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {onSaveAndListen && (
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button onClick={onSaveAndListen} disabled={!line?.trim()}>
              <Volume2 className="h-4 w-4 mr-1" aria-hidden="true" /> Save and make a new take
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
