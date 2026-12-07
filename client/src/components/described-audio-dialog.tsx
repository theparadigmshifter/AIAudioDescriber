/**
 * "Described audio for YouTube": the video's own sound with the descriptions
 * mixed in, full length, at the level web players use. Made as a job on the
 * server (it keeps going if the window closes), then downloaded as WAV or MP3.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { activeJob, followJob, startJob, useAlive } from "@/lib/jobs";
import { friendlyError } from "@shared/friendly-error";
import type { JobView } from "@shared/jobs";
import { t as tx, formatLocale } from "@/i18n";

interface Info { built: boolean; builtAt?: string; durationMs?: number; lines?: number; skipped?: number; loudness?: { lufs: number }; wav?: boolean }

export function DescribedAudioDialog({ fileId, open, onOpenChange }: { fileId: number; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const alive = useAlive();
  const infoKey = [`/api/script/${fileId}/described-audio/info`];
  const info = useQuery<Info>({ queryKey: infoKey, enabled: open });
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const follow = async (job: JobView) => {
    setError(null);
    setProgress({ done: job.progressDone, total: job.progressTotal });
    try {
      const end = await followJob(fileId, job, (j) => setProgress({ done: j.progressDone, total: j.progressTotal }), alive);
      if (!end) return;
      if (end.status === "done") await queryClient.invalidateQueries({ queryKey: infoKey });
      else if (end.status === "failed") setError(friendlyError(end.error ?? ""));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      if (alive()) setProgress(null);
    }
  };

  // Opening the window while it is being made (another tab, or before a reload): show its progress.
  useEffect(() => {
    if (!open || progress) return;
    activeJob(fileId, "ad_mix").then((j) => { if (j && alive()) follow(j); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fileId]);

  const make = () => {
    setProgress({ done: 0, total: 0 });
    startJob(`/api/script/${fileId}/described-audio`).then(({ job }) => follow(job)).catch((e) => { setProgress(null); setError(friendlyError(e)); });
  };

  const data = info.data?.built ? info.data : null;
  const mixing = progress && progress.total > 0 && progress.done >= progress.total - 1;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("Described audio for YouTube")}</DialogTitle>
          <DialogDescription>
            {tx("The video's own sound with the descriptions mixed in, as long as the video, at the level YouTube plays (−14 LUFS).")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <ol className="list-decimal space-y-1 pl-5 text-gray-700 dark:text-gray-300">
            <li>{tx("Make the described audio (it uses each line's locked take, else its newest take; lines without a take are voiced now).")}</li>
            <li>{tx("In YouTube Studio, open the video, then Languages, and click Add next to Descriptive audio.")}</li>
            <li>{tx("Choose the downloaded file. The video needs its original audio track in the same language.")}</li>
          </ol>

          {progress ? (
            <div role="status" aria-live="polite" className="rounded-md border border-gray-200 p-3 dark:border-gray-700">
              <div className="mb-1.5 flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {progress.total === 0 ? tx("Starting…") : mixing ? tx("Mixing with the video's sound…") : tx("Voicing line {{done}} of {{total}}…", { done: progress.done, total: progress.total - 1 })}
              </div>
              <Progress value={progress.total ? (progress.done / progress.total) * 100 : 0} className="h-1.5" aria-label={tx("Described audio progress")} />
              <p className="mt-1.5 text-xs text-gray-500">{tx("This runs on the server: you can close this window and come back.")}</p>
            </div>
          ) : data ? (
            <div className="rounded-md border border-gray-200 p-3 dark:border-gray-700">
              <p className="text-gray-700 dark:text-gray-300">
                {tx("Made {{when}}. Description lines in it: {{n}}.", { when: new Date(data.builtAt!).toLocaleString(formatLocale()), n: data.lines ?? 0 })}
                {data.skipped ? ` ${tx("Left out, no words yet: {{n}}.", { n: data.skipped })}` : ""}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.wav !== false && <Button asChild size="sm"><a href={`/api/script/${fileId}/described-audio.wav`} download><Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{tx("Download WAV (best quality)")}</a></Button>}
                <Button asChild size="sm" variant="outline"><a href={`/api/script/${fileId}/described-audio.mp3`} download><Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{tx("Download MP3 (smaller)")}</a></Button>
              </div>
              {data.wav === false && <p className="mt-2 text-xs text-gray-500" data-testid="described-wav-cleared">{tx("An app update cleared the WAV copy (the MP3 is kept). Click Make again to get the WAV: no cost.")}</p>}
              <p className="mt-2 text-xs text-gray-500">{tx("Edits made after this show after Make again.")} {tx("These downloads are named DRAFT; the delivery copy is in Final export.")}</p>
            </div>
          ) : null}

          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>{tx("Close")}</Button>
            <Button onClick={make} disabled={!!progress}>{data ? tx("Make again") : tx("Make described audio")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
