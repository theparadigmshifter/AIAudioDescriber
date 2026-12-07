/**
 * Publish pack (roadmap: Described Classics, Phase 0): from a finished
 * project, the film with the described soundtrack (MP4) and an "audio movie"
 * podcast episode (MP3 with chapters, optional spoken intro and outro).
 * Made as a job on the server; offered only when the final check passes.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { activeJob, followJob, startJob, useAlive } from "@/lib/jobs";
import { friendlyError } from "@shared/friendly-error";
import type { JobView } from "@shared/jobs";
import { chapterClock, type Chapter } from "@shared/podcast-chapters";
import { t as tx, formatLocale } from "@/i18n";

interface Info {
  built: boolean; current?: boolean; builtAt?: string; pictureCopied?: boolean;
  filmBytes?: number; podcastBytes?: number; podcastMs?: number; chapters?: Chapter[]; intro?: boolean; outro?: boolean;
  shorts?: { startMs: number; endMs: number; bytes: number }[];
}

const STORE = "narratecue-publish-pack";
const MAX = 600;
function remembered(): { intro: string; outro: string } {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "{}");
    return { intro: typeof v.intro === "string" ? v.intro : "", outro: typeof v.outro === "string" ? v.outro : "" };
  } catch { return { intro: "", outro: "" }; }
}
const mb = (bytes = 0) => `${(bytes / 1_048_576).toLocaleString(formatLocale(), { maximumFractionDigits: 1 })} MB`;

/** Chapters as YouTube reads them in a description: the film's own times (no intro), first at 0:00. */
export function youtubeChapters(chapters: Chapter[], intro: boolean): string {
  const offset = intro ? chapters[0]?.endMs ?? 0 : 0;
  return chapters
    .filter((c, i) => !(intro && i === 0) && c.title !== "Outro")
    .map((c) => `${chapterClock(Math.max(0, c.startMs - offset))} ${c.title}`)
    .join("\n");
}

export function PublishPackDialog({ fileId, title, open, onOpenChange }: { fileId: number; title: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const alive = useAlive();
  const infoKey = [`/api/script/${fileId}/publish-pack/info`];
  const info = useQuery<Info>({ queryKey: infoKey, enabled: open, staleTime: 0 });
  const [intro, setIntro] = useState(() => remembered().intro);
  const [outro, setOutro] = useState(() => remembered().outro);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify({ intro, outro })); } catch { /* private mode: not remembered */ }
  }, [intro, outro]);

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

  useEffect(() => {
    if (!open || progress) return;
    activeJob(fileId, "publish_pack").then((j) => { if (j && alive()) follow(j); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fileId]);

  // [TITLE] in the intro or outro becomes this project's title, so one text serves every film.
  const fill = (text: string) => text.split("[TITLE]").join(title).trim();
  const make = () => {
    setProgress({ done: 0, total: 0 });
    startJob(`/api/script/${fileId}/publish-pack`, { title, intro: fill(intro), outro: fill(outro) })
      .then(({ job }) => follow(job))
      .catch((e) => { setProgress(null); setError(friendlyError(e)); });
  };

  const copyChapters = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => alive() && setCopied(false), 2000); } catch { /* clipboard blocked: the list stays visible to select */ }
  };

  const data = info.data?.built ? info.data : null;
  const chapters = data?.chapters ?? [];
  const ytChapters = data ? youtubeChapters(chapters, !!data.intro) : "";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" data-testid="publish-pack-dialog">
        <DialogHeader>
          <DialogTitle>{tx("Publish pack")}</DialogTitle>
          <DialogDescription>
            {tx("Ready-to-post files from this finished project: the film with audio description, an audio movie for podcasts, and vertical shorts.")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="space-y-1">
            <Label htmlFor="pack-intro">{tx("Spoken intro (optional)")}</Label>
            <Textarea id="pack-intro" rows={2} maxLength={MAX} value={intro} onChange={(e) => setIntro(e.target.value)}
              placeholder={tx("You're listening to [TITLE], with audio description.")} disabled={!!progress} />
            <Label htmlFor="pack-outro">{tx("Spoken outro (optional)")}</Label>
            <Textarea id="pack-outro" rows={2} maxLength={MAX} value={outro} onChange={(e) => setOutro(e.target.value)}
              placeholder={tx("Thanks for listening.")} disabled={!!progress} />
            <p className="text-xs text-gray-500">{tx("Read by the project's voice in the podcast only. [TITLE] becomes the project's name; your text is kept for the next project.")}</p>
          </div>

          {progress ? (
            <div role="status" aria-live="polite" className="rounded-md border border-gray-200 p-3 dark:border-gray-700">
              <div className="mb-1.5 flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                {progress.total === 0 ? tx("Starting…") : progress.total === 4 ? tx("Making the pack: step {{done}} of 4…", { done: Math.min(4, progress.done + 1) }) : tx("Making the described audio first: {{done}} of {{total}}…", { done: progress.done, total: progress.total })}
              </div>
              <Progress value={progress.total ? (progress.done / progress.total) * 100 : 0} className="h-1.5" aria-label={tx("Publish pack progress")} />
              <p className="mt-1.5 text-xs text-gray-500">{tx("This runs on the server: you can close this window and come back.")}</p>
            </div>
          ) : data ? (
            <div className="rounded-md border border-gray-200 p-3 dark:border-gray-700" data-testid="publish-pack-ready">
              <p className="text-gray-700 dark:text-gray-300">{tx("Made {{when}}.", { when: new Date(data.builtAt!).toLocaleString(formatLocale()) })}</p>
              {data.current ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button asChild size="sm"><a href={`/api/script/${fileId}/publish-pack/film`} download data-testid="pack-film">
                    <Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{tx("Film with AD (MP4, {{size}})", { size: mb(data.filmBytes) })}</a></Button>
                  <Button asChild size="sm" variant="outline"><a href={`/api/script/${fileId}/publish-pack/podcast`} download data-testid="pack-podcast">
                    <Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{tx("Audio movie (MP3, {{size}})", { size: mb(data.podcastBytes) })}</a></Button>
                </div>
              ) : null}
              {data.current && (
                <div className="mt-3" data-testid="pack-shorts">
                  <p className="font-medium">{tx("Shorts (vertical, for Shorts, Reels and TikTok)")}</p>
                  {data.shorts === undefined ? (
                    <p className="mt-1 text-xs text-gray-500">{tx("This pack was made before shorts existed. Make it again to get them.")}</p>
                  ) : data.shorts.length === 0 ? (
                    <p className="mt-1 text-xs text-gray-500">{tx("No shorts: they need a film of at least 30 seconds with descriptions.")}</p>
                  ) : (
                    <div className="mt-1 flex flex-wrap gap-2">
                      {data.shorts.map((c, i) => (
                        <Button key={i} asChild size="sm" variant="outline"><a href={`/api/script/${fileId}/publish-pack/short-${i + 1}`} download data-testid={`pack-short-${i + 1}`}
                          aria-label={tx("Short {{n}}, from {{from}} to {{to}}", { n: i + 1, from: chapterClock(c.startMs), to: chapterClock(c.endMs) })}>
                          <Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{tx("Short {{n}} · {{from}} ({{size}})", { n: i + 1, from: chapterClock(c.startMs), size: mb(c.bytes) })}</a></Button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {!data.current && (
                <p className="mt-1 text-amber-800">{tx("The script changed after this pack was made. Make it again to download.")}</p>
              )}
              {!data.pictureCopied && <p className="mt-1 text-xs text-gray-500">{tx("The picture was converted so web players can play it.")}</p>}
              {ytChapters && (
                <div className="mt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{tx("Chapters for the YouTube description")}</span>
                    <Button size="sm" variant="ghost" onClick={() => copyChapters(ytChapters)} data-testid="pack-copy-chapters">
                      <Copy className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{copied ? tx("Copied") : tx("Copy")}
                    </Button>
                  </div>
                  {ytChapters.split("\n").length < 3 && <p className="mt-1 text-xs text-gray-500">{tx("YouTube shows chapters only when there are 3 or more (films over about 20 minutes).")}</p>}
                  <pre className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap rounded bg-gray-50 p-2 text-xs dark:bg-gray-900" data-testid="pack-chapters">{ytChapters}</pre>
                </div>
              )}
            </div>
          ) : null}

          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>{tx("Close")}</Button>
            <Button onClick={make} disabled={!!progress} data-testid="pack-make">{data ? tx("Make again") : tx("Make publish pack")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
