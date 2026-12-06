/**
 * "Add a demo project": the person picks one of the three short films, reads
 * what it shows off, and adds just that one (owner, Dec 6, 2026). Films they
 * already have are marked and can't be picked again.
 */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { friendlyError } from "@shared/friendly-error";
import { CheckCircle2, Clapperboard, Loader2 } from "lucide-react";
import { t as tx } from "@/i18n";

type DemoId = "tears-of-steel" | "sintel" | "night-of-the-living-dead";

interface Demo { id: DemoId; title: string; kind: string; shows: string[]; note?: string }

/** Built per render so every text goes through tx() in the current language. */
const demos = (): Demo[] => [
  {
    id: "tears-of-steel", title: tx("Tears of Steel"),
    kind: tx("Live-action science fiction with visual effects (2012), 5 minutes"),
    shows: [
      tx("A big cast: eight named speakers to approve"),
      tx("Busy scenes full of action and effects to describe"),
      tx("Short gaps between lines: tests tight, well-timed descriptions"),
    ],
  },
  {
    id: "sintel", title: tx("Sintel"),
    kind: tx("Animated fantasy (2010), 5 minutes"),
    shows: [
      tx("Long stretches with no dialogue: lots of room for description"),
      tx("Two speakers, so the cast is quick to approve"),
      tx("Best for seeing Auto draft and voice a whole scene"),
    ],
  },
  {
    id: "night-of-the-living-dead", title: tx("Night of the Living Dead"),
    kind: tx("Black-and-white horror classic (1968), 5 minutes"),
    shows: [
      tx("Black-and-white picture and old mono sound"),
      tx("Lots of dialogue: descriptions must fit in the short pauses"),
      tx("Three speakers, and a classic of accessible-media demos"),
    ],
    note: tx("Public domain in the US only: ask before showing it outside the US."),
  },
];

export function DemoPicker({ open, onOpenChange, have }: { open: boolean; onOpenChange: (open: boolean) => void; have: string[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const list = demos();
  const firstFree = list.find((d) => !have.includes(d.id))?.id ?? null;
  const [picked, setPicked] = useState<DemoId | null>(null);
  const choice = picked && !have.includes(picked) ? picked : firstFree;

  const add = useMutation({
    mutationFn: async (demo: DemoId) => {
      const res = await fetch("/api/library/demo-projects", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ demo }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `The server answered ${res.status}`);
      return body as { added: Array<{ id: number; title: string }> };
    },
    onSuccess: ({ added }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
      toast(added.length
        ? { title: tx("Demo project added: {{title}}", { title: added[0].title }), description: tx("It opens with its dialogue and cast. Approve the cast, then start describing.") }
        : { title: tx("You already have this demo project") });
      setPicked(null);
      onOpenChange(false);
    },
    onError: (e) => toast({ title: tx("Could not add the demo project"), description: friendlyError(e), variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !add.isPending && onOpenChange(o)}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tx("Pick a demo project")}</DialogTitle>
          <DialogDescription>
            {tx("Each is a 5-minute film clip with its dialogue and cast ready: nothing to upload. Pick one to add to your library.")}
          </DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label={tx("Demo projects")} className="space-y-3">
          {list.map((d) => {
            const owned = have.includes(d.id);
            const on = choice === d.id;
            return (
              <button
                key={d.id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={d.title}
                disabled={owned || add.isPending}
                onClick={() => setPicked(d.id)}
                className={`w-full rounded-lg border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 ${
                  on ? "border-purple-600 bg-purple-50 ring-1 ring-purple-600" : "border-gray-200 hover:bg-gray-50"
                } ${owned ? "cursor-not-allowed opacity-60" : ""}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-brand-night">{d.title}</p>
                    <p className="text-xs text-gray-600">{d.kind}</p>
                  </div>
                  {owned ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-800">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> {tx("In your library")}
                    </span>
                  ) : (
                    <span aria-hidden="true" className={`mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${on ? "border-purple-600 bg-purple-600 shadow-[inset_0_0_0_2px_white]" : "border-gray-400"}`} />
                  )}
                </div>
                <p className="mt-2 text-xs font-medium text-gray-700">{tx("What it shows off:")}</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-gray-800">
                  {d.shows.map((s) => <li key={s}>{s}</li>)}
                </ul>
                {d.note && <p className="mt-2 text-xs text-amber-800">{d.note}</p>}
              </button>
            );
          })}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={add.isPending}>{tx("Cancel")}</Button>
          <Button onClick={() => choice && add.mutate(choice)} disabled={!choice || add.isPending}>
            {add.isPending
              ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> {tx("Adding the demo…")}</>
              : <><Clapperboard className="mr-1.5 h-4 w-4" aria-hidden="true" /> {choice ? tx("Add this demo") : tx("You have all three demos")}</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
