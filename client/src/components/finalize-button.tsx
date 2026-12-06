/**
 * Finalize (owner, Dec 6, 2026): in the editor's top bar. Once the final check
 * passes for audio (every line locked with its take, nothing left to fix), it
 * marks the project done and builds the AD track from the locked takes; the
 * Library then offers +AD and AD only. Any later change to a line undoes it by
 * itself. Not ready yet: the Final export window opens with what's left.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { friendlyError } from "@shared/friendly-error";
import { t as tx } from "@/i18n";

interface AdInfo { finalized?: boolean; ready?: boolean; building?: boolean }

export function FinalizeButton({ fileId, scriptVersion, onNotReady }: {
  fileId: number;
  /** When the script last changed (finalized is asked again then). */
  scriptVersion: number;
  onNotReady: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const key = [`/api/script/${fileId}/ad-track/info`];
  const info = useQuery<AdInfo>({ queryKey: key, enabled: fileId > 0 });
  const [busy, setBusy] = useState(false);
  useEffect(() => { queryClient.invalidateQueries({ queryKey: key }); }, [scriptVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const finalized = info.data?.finalized === true;

  const run = async () => {
    if (finalized) {
      toast({ title: tx("Already finalized"), description: tx("The Library offers +AD and AD only. Any change to a line undoes Finalize; click it again after.") });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/script/${fileId}/finalize`, { method: "POST", credentials: "include" });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409) {
        const n = (body.check?.items ?? []).filter((i: { severity: string }) => i.severity === "block").length;
        toast({
          title: tx("Not ready to finalize"),
          description: n === 1 ? tx("1 thing to fix first. The Final export window shows it.") : tx("{{n}} things to fix first. The Final export window shows them.", { n }),
        });
        queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}/final-check`] });
        onNotReady();
        return;
      }
      if (!res.ok) throw new Error(body.error ?? `The server answered ${res.status}`);
      toast({
        title: tx("Finalized"),
        description: body.building
          ? tx("Building the AD track from the locked takes. +AD and AD only open in the Library when it's done.")
          : tx("+AD and AD only are now open in the Library."),
      });
    } catch (e) {
      toast({ title: tx("Could not finalize"), description: friendlyError(e), variant: "destructive" });
    } finally {
      setBusy(false);
      queryClient.invalidateQueries({ queryKey: key });
    }
  };

  return (
    <Button
      variant={finalized ? "default" : "outline"}
      size="sm"
      onClick={run}
      disabled={busy}
      className={`text-sm mr-2 ${finalized ? "bg-green-700 text-white hover:bg-green-800" : ""}`}
      aria-pressed={finalized}
      data-testid="finalize"
      title={finalized ? tx("Finalized: the Library offers +AD and AD only") : tx("Mark the project done: the Library then offers +AD and AD only")}
    >
      {busy ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" aria-hidden="true" />
        : finalized ? <CheckCircle2 className="h-4 w-4 mr-1.5" aria-hidden="true" />
        : <Lock className="h-4 w-4 mr-1.5" aria-hidden="true" />}
      {finalized ? tx("Finalized") : tx("Finalize")}
    </Button>
  );
}
