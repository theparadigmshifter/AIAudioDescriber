/**
 * "+" between lines in the editor (owner's go, Dec 8, 2026): adds an empty
 * description line in the time between two lines (shared/insert-line.ts).
 * When there's no room it says so and offers to borrow time from a
 * neighbouring description line, with the times it would get.
 */
import { useState } from "react";
import { Plus, Loader2, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import type { BorrowOffer, BorrowSide } from "@shared/insert-line";
import { t as tx } from "@/i18n";

const secs = (ms: number) => (ms / 1000).toFixed(1);

export function InsertLine({ fileId, afterId, onAdded, label }: {
  fileId: string | number; afterId: number | null; onAdded: (id: number) => void; label: string;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [noRoom, setNoRoom] = useState<{ gapMs: number; borrow: BorrowOffer[] } | null>(null);

  const add = async (borrow?: BorrowSide) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/script/${fileId}/segments/insert`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ afterId, ...(borrow ? { borrow } : {}) }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 409 && d.noRoom) { setNoRoom({ gapMs: d.gapMs ?? 0, borrow: d.borrow ?? [] }); return; }
      if (!r.ok) throw new Error(d.error || String(r.status));
      setNoRoom(null);
      await queryClient.refetchQueries({ queryKey: [`/api/script/${fileId}`] });
      onAdded(Number(d.segment.id));
    } catch {
      toast({ title: tx("Couldn't add the line"), description: tx("Try again in a moment."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="group relative flex min-h-[0.75rem] flex-col items-center" data-testid="insert-line">
      <button
        type="button"
        onClick={() => add()}
        disabled={busy}
        aria-label={label}
        title={label}
        className="flex h-6 items-center gap-1 rounded-full border border-dashed border-transparent px-2 text-xs text-gray-400 opacity-60 transition hover:border-brand-blue hover:text-brand-blue-strong hover:opacity-100 focus-visible:border-brand-blue focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
        data-testid="insert-line-button"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
        <span className="hidden sm:group-hover:inline" aria-hidden="true">{tx("Add a description here")}</span>
      </button>
      {noRoom && (
        <div role="status" className="mt-1 w-full rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100" data-testid="insert-line-no-room">
          <div className="flex items-start justify-between gap-2">
            <p>
              {noRoom.gapMs > 0
                ? tx("Only {{s}} s here: too short for a description.", { s: secs(noRoom.gapMs) })
                : tx("No time between these two lines for a description.")}
              {noRoom.borrow.length === 0 && " " + tx("Shorten or move a neighbouring description first; dialogue and locked lines can't give time.")}
            </p>
            <button type="button" onClick={() => setNoRoom(null)} aria-label={tx("Close")} className="shrink-0 rounded p-0.5 hover:bg-amber-100 dark:hover:bg-amber-900">
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          {noRoom.borrow.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {noRoom.borrow.map((b) => (
                <Button key={b.side} size="sm" variant="outline" className="h-7 text-xs" disabled={busy} onClick={() => add(b.side)} data-testid={`insert-line-borrow-${b.side}`}>
                  {b.side === "above"
                    ? tx("Take time from the line above ({{s}} s)", { s: secs(b.endMs - b.startMs) })
                    : tx("Take time from the line below ({{s}} s)", { s: secs(b.endMs - b.startMs) })}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
