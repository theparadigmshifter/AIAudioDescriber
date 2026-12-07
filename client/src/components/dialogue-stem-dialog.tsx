/**
 * "Split dialogue": the video's sound split into a dialogue track and a music
 * and effects (M&E) track, on the server, in the background, at low priority
 * (owner's choice, Dec 7, 2026; free). About twice the video's length.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { activeJob, cancelJob, followJob, startJob, useAlive } from "@/lib/jobs";
import { friendlyError } from "@shared/friendly-error";
import type { JobView } from "@shared/jobs";
import { t as tx, formatLocale } from "@/i18n";

interface Info { built: boolean; builtAt?: string; durationMs?: number; tookMs?: number }

const minutes = (ms: number) => Math.max(1, Math.round(ms / 60_000));

export function DialogueStemDialog({ fileId, durationMs, open, onOpenChange }: { fileId: number; durationMs?: number | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const alive = useAlive();
  const infoKey = [`/api/script/${fileId}/dialogue-stem/info`];
  const info = useQuery<Info>({ queryKey: infoKey, enabled: open });
  const [job, setJob] = useState<JobView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const follow = async (j: JobView) => {
    setError(null);
    setJob(j);
    try {
      const end = await followJob(fileId, j, (u) => setJob(u), alive);
      if (!end) return;
      if (end.status === "done") await queryClient.invalidateQueries({ queryKey: infoKey });
      else if (end.status === "failed") setError(friendlyError(end.error ?? ""));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      if (alive()) setJob(null);
    }
  };

  // Opening the window while a split runs (another tab, or after a reload): show its progress.
  useEffect(() => {
    if (!open || job) return;
    activeJob(fileId, "dialogue_stem").then((j) => { if (j && alive()) follow(j); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fileId]);

  const start = () => {
    setError(null);
    startJob(`/api/script/${fileId}/dialogue-stem`).then(({ job: j }) => follow(j)).catch((e) => setError(friendlyError(e)));
  };
  const stop = () => { if (job) cancelJob(fileId, job.id).catch(() => {}); };

  const data = info.data?.built ? info.data : null;
  const waiting = job?.status === "queued";
  const pct = job && job.progressTotal ? (job.progressDone / job.progressTotal) * 100 : 0;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("Split dialogue")}</DialogTitle>
          <DialogDescription>
            {tx("Splits the video's sound into two tracks: the voices (dialogue) and everything else (music and effects). Useful for films with loud music.")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <ul className="list-disc space-y-1 pl-5 text-gray-700 dark:text-gray-300">
            <li>{tx("Free. It runs on our server in the background, after other work, so it takes about twice the video's length.")}</li>
            {durationMs ? <li>{tx("For this video: about {{n}} minutes.", { n: minutes(durationMs * 2) })}</li> : null}
            <li>{tx("Once split, the caption timing check listens to the dialogue only.")}</li>
          </ul>

          {job ? (
            <div role="status" aria-live="polite" className="rounded-md border border-gray-200 p-3 dark:border-gray-700" data-testid="dialogue-stem-progress">
              <div className="mb-1.5 flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {waiting
                  ? tx("Waiting for the server (one split at a time)…")
                  : job.progressTotal
                    ? tx("Splitting… {{pct}}%", { pct: Math.floor(pct) })
                    : tx("Starting…")}
              </div>
              <Progress value={pct} className="h-1.5" aria-label={tx("Dialogue split progress")} />
              <p className="mt-1.5 text-xs text-gray-500">{tx("You can close this window and come back. An app update restarts the split from the beginning.")}</p>
            </div>
          ) : data ? (
            <div className="rounded-md border border-gray-200 p-3 dark:border-gray-700" data-testid="dialogue-stem-ready">
              <p className="text-gray-700 dark:text-gray-300">{tx("Split {{when}}.", { when: new Date(data.builtAt!).toLocaleString(formatLocale()) })}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild size="sm"><a href={`/api/script/${fileId}/dialogue-stem/dialogue.m4a`} download><Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{tx("Download dialogue")}</a></Button>
                <Button asChild size="sm" variant="outline"><a href={`/api/script/${fileId}/dialogue-stem/me.m4a`} download><Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{tx("Download music and effects")}</a></Button>
              </div>
              <p className="mt-2 text-xs text-gray-500">{tx("These downloads are named DRAFT: an automatic split can leave traces of music in the dialogue.")}</p>
            </div>
          ) : null}

          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>{tx("Close")}</Button>
            {job ? (
              <Button variant="outline" onClick={stop} disabled={job.cancelRequested}>{tx("Stop")}</Button>
            ) : (
              <Button onClick={start} data-testid="dialogue-stem-start">{data ? tx("Split again") : tx("Split dialogue")}</Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
