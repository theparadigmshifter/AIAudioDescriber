import { useEffect, useState } from "react";
import { friendlyError } from "@shared/friendly-error";
import { useQueryClient } from "@tanstack/react-query";
import { Wand2, RefreshCw, AlertTriangle, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

import { t as tx } from "@/i18n";
interface Draft {
  text: string;
  fit: { fits: boolean; overBy: number; charCount: number; maxChars: number; estimatedSeconds: number; availableSeconds: number };
  style: { issues: string[]; suggestions: string[] };
  usage: { costUsd: number | null };
}

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/**
 * "AI" on one description: a fresh draft from the frames around the gap, the
 * cast and the Netflix rules (the same drafting as "Draft all"). The writer
 * can edit it; nothing is saved until "Use this".
 */
export function AiDraftDialog({ fileId, segment, onClose, onUsed }: {
  fileId: string | number;
  segment: { id: number | string; startMs: number; endMs: number; description: string } | null;
  onClose: () => void;
  /** Called with the saved words, so an open edit box can show them. */
  onUsed?: (segmentId: number | string, text: string) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const run = async () => {
    if (!segment) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/script/${fileId}/segments/${segment.id}/draft`, { method: "POST" });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        const ref = out.ref ? ` (Reference: ${out.ref})` : "";
        if (out.reason) {
          setError(out.reason + ref);
          return;
        }
        throw Object.assign(new Error(out.blockers?.join(" ") || out.error || `The server answered ${res.status}`), { ref });
      }
      setDraft(out.draft);
      setText(out.draft.text);
    } catch (e) {
      console.error(e);
      setError(friendlyError(e, "Could not draft") + ((e as { ref?: string })?.ref ?? ""));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setDraft(null);
    setText("");
    setError(null);
    // Nothing runs until the writer clicks "Create AD cue" (looking at frames costs time and money).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segment?.id]);

  const use = async () => {
    if (!segment || !text.trim()) return;
    setSaving(true);
    try {
      await apiRequest("PUT", `/api/script/${fileId}/segments/${segment.id}`, { description: text });
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
      onUsed?.(segment.id, text);
      toast({ title: tx("Description saved") });
      onClose();
    } catch (e) {
      toast({ title: tx("Could not save"), description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!segment} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Wand2 className="h-4 w-4" aria-hidden="true" /> {tx("AI draft")}</DialogTitle>
          <DialogDescription>
            {segment && <>{tx("Gap")} {clock(segment.startMs)} → {clock(segment.endMs)}. </>}
            {tx("\"Create AD cue\" looks at the frames around this gap and drafts a description using the cast and the Netflix rules. Edit it if you like; it's saved only when you click \"Use this\".")}
          </DialogDescription>
        </DialogHeader>

        {segment?.description.trim() && (
          <div className="text-sm">
            <div className="text-[11px] font-medium text-gray-600">{tx("Now")}</div>
            <p className="text-gray-800">{segment.description}</p>
          </div>
        )}

        {loading && <p className="text-sm text-gray-600" role="status">{tx("Analyzing the frames and drafting…")}</p>}
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        {draft && !loading && (
          <div className="space-y-2">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-label={tx("AI draft")} />
            <div className={`text-xs flex items-center gap-1 ${draft.fit.fits ? "text-green-700" : "text-amber-700"}`}>
              {draft.fit.fits ? <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" /> : <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
              {draft.fit.fits
                ? tx("Fits the gap (about {{v0}} s of {{v1}} s).", { v0: draft.fit.estimatedSeconds.toFixed(1), v1: draft.fit.availableSeconds.toFixed(1) })
                : tx("{{overBy}} characters too long for the gap.", { overBy: draft.fit.overBy })}
              {typeof draft.usage.costUsd === "number" && <span className="text-gray-500 ml-2">{tx("AI cost about $")}{draft.usage.costUsd.toFixed(3)}</span>}
            </div>
            {draft.style.issues.length > 0 && (
              <ul className="text-xs text-amber-800 list-disc pl-4">{draft.style.issues.map((i) => <li key={i}>{i}</li>)}</ul>
            )}
          </div>
        )}

        <DialogFooter>
          {draft || error ? (
            <Button variant="outline" onClick={run} disabled={loading}>
              <RefreshCw className="h-4 w-4 mr-1" aria-hidden="true" /> {error && !draft ? tx("Try again") : tx("Draft another")}
            </Button>
          ) : (
            <Button onClick={run} disabled={loading} autoFocus>
              <Wand2 className="h-4 w-4 mr-1" aria-hidden="true" /> {loading ? tx("Analyzing…") : tx("Create AD cue")}
            </Button>
          )}
          {draft && <Button onClick={use} disabled={loading || saving || !text.trim()}>{tx("Use this")}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
