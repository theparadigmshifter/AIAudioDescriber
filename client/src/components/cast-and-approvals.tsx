/**
 * The approvals bar above the script, and the Cast window.
 *
 * AI drafting stays locked until the cast is approved and, when the
 * transcript's confidence is below the threshold, the script too. This keeps
 * AI spending under the writer's control.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle, AlertTriangle, Users, Plus, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface Character {
  id: string;
  name: string;
  note: string;
  speakerLabel: string | null;
  nameFromMs: number | null;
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

export function ApprovalsBar({ fileId }: { fileId: string | number }) {
  const { data: r } = useReadiness(fileId);
  const [castOpen, setCastOpen] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  if (!r) return null;

  const approveScript = async () => {
    await apiRequest("POST", `/api/files/${fileId}/approve/script`);
    queryClient.invalidateQueries({ queryKey: [`/api/files/${fileId}/readiness`] });
    toast({ title: "Script approved", description: "AI drafting can use this dialogue." });
  };
  const pct = (n: number) => `${Math.round(n * 100)}%`;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border px-4 py-2 text-sm bg-white dark:bg-gray-800 mb-4">
      <span className="font-medium">Before AI drafting:</span>

      <span className="flex items-center gap-1.5">
        {r.cast.approved ? <CheckCircle className="h-4 w-4 text-green-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
        Cast {r.cast.approved ? "approved" : "not approved"} ({r.cast.count})
        <Button size="sm" variant="outline" className="h-7 text-xs ml-1" onClick={() => setCastOpen(true)}>
          <Users className="h-3 w-3 mr-1" /> {r.cast.approved ? "Edit cast" : "Review cast"}
        </Button>
      </span>

      <span className="flex items-center gap-1.5">
        {!r.script.needsApproval || r.script.approved ? <CheckCircle className="h-4 w-4 text-green-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
        {r.script.score === null
          ? "Script: no transcription score (typed or imported)"
          : `Transcript ${pct(r.script.score)} sure (needs ${pct(r.script.threshold)})`}
        {r.script.lowLines.length > 0 && `, ${r.script.lowLines.length} line${r.script.lowLines.length === 1 ? "" : "s"} to check`}
        {r.script.needsApproval && !r.script.approved && (
          <Button size="sm" className="h-7 text-xs ml-1" onClick={approveScript} title="Approve once you've read the dialogue and fixed the flagged lines.">
            Approve script
          </Button>
        )}
        {r.script.needsApproval && r.script.approved && " (approved)"}
      </span>

      <span className={`ml-auto font-medium ${r.ready ? "text-green-700" : "text-amber-700"}`}>
        {r.ready ? "AI drafting unlocked" : "AI drafting locked"}
      </span>

      <CastDialog fileId={fileId} open={castOpen} onOpenChange={setCastOpen} />
    </div>
  );
}

function CastDialog({ fileId, open, onOpenChange }: { fileId: string | number; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data } = useQuery<{ characters: Character[] }>({ queryKey: [`/api/files/${fileId}/characters`], enabled: open });
  const [rows, setRows] = useState<Array<Character & { from: string }>>([]);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  useEffect(() => {
    if (open && data) setRows(data.characters.map((c) => ({ ...c, from: formatClock(c.nameFromMs) })));
  }, [open, data]);

  const update = (i: number, patch: Partial<Character & { from: string }>) =>
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async (andApprove: boolean) => {
    const characters: Character[] = [];
    for (const r of rows) {
      const nameFromMs = parseClock(r.from);
      if (nameFromMs === undefined) {
        toast({ title: `${r.name || "A character"}: "name from" isn't a time`, description: "Use m:ss, e.g. 1:05, or leave it empty.", variant: "destructive" });
        return;
      }
      characters.push({ id: r.id, name: r.name, note: r.note, speakerLabel: r.speakerLabel, nameFromMs });
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/files/${fileId}/characters`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ characters }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "Could not save the cast");
      if (andApprove) await apiRequest("POST", `/api/files/${fileId}/approve/cast`);
      for (const key of [`/api/files/${fileId}/characters`, `/api/files/${fileId}/readiness`, `/api/script/${fileId}`]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast({
        title: andApprove ? "Cast saved and approved" : "Cast saved",
        description:
          (out.relabelledLines ? `${out.relabelledLines} dialogue line(s) now show the new names. ` : "") +
          (!andApprove && out.approvalWithdrawn ? "The cast changed, so it needs approving again before AI drafting." : ""),
      });
      onOpenChange(false);
    } catch (e) {
      toast({ title: "Could not save the cast", description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Cast</DialogTitle>
          <DialogDescription>
            Names and a one-line look for each character. Every AI draft uses this list. "Name from" is when the programme
            first gives the name: before that, the AI describes the person instead (Netflix rule). Leave it empty to use the
            name from the start. Renaming a speaker also updates their dialogue lines.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 max-h-[55vh] overflow-y-auto">
          <div className="grid grid-cols-[1fr_2fr_90px_32px] gap-2 text-xs font-medium text-gray-500">
            <span>Name</span><span>Looks (one line)</span><span>Name from</span><span />
          </div>
          {rows.map((r, i) => (
            <div key={r.id} className="grid grid-cols-[1fr_2fr_90px_32px] gap-2 items-center">
              <div>
                <Input value={r.name} maxLength={60} onChange={(e) => update(i, { name: e.target.value })} aria-label="Name" />
                {r.speakerLabel && r.speakerLabel !== r.name && <div className="text-[11px] text-gray-500 mt-0.5">transcript: {r.speakerLabel}</div>}
              </div>
              <Input value={r.note} maxLength={200} placeholder="e.g. bald, goatee, wire glasses" onChange={(e) => update(i, { note: e.target.value })} aria-label="Looks" />
              <Input value={r.from} placeholder="start" onChange={(e) => update(i, { from: e.target.value })} aria-label="Name from" />
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setRows((p) => p.filter((_, j) => j !== i))} aria-label="Remove">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setRows((p) => [...p, { id: `c${Date.now()}`, name: "", note: "", speakerLabel: null, nameFromMs: null, from: "" }])
            }
          >
            <Plus className="h-4 w-4 mr-1" /> Add a character
          </Button>
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => save(false)}>Save</Button>
          <Button disabled={saving} onClick={() => save(true)}>Save and approve</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
