import { useCallback, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { useDropzone } from "react-dropzone";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle, Edit, Eye, EyeOff, FileQuestion, FileText, FileVideo, FileAudio, Loader2, Pause, Play, RotateCcw, ScrollText, Upload, Users, X } from "lucide-react";
import { friendlyError } from "@shared/friendly-error";
import { validateFile, formatFileSize } from "@shared/utils";
import { MAX_MEDIA_SECONDS } from "@shared/limits";
import { classify, matchToVideo, needsHead, type Classified, type ClassifyReason, type MatchReason } from "@shared/ingest";
import { Card, CardContent } from "@/components/ui/card";
import { LibraryCast } from "@/components/cast-and-approvals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { t as tx } from "@/i18n";
import { FrameRateSelect } from "@/components/project-clock-dialog";
import { LocalPreview } from "@/components/local-preview";
import { UploadPauser, uploadResumable, type UploadNote } from "@/lib/resumable-upload";

/**
 * One drop for a video and its supporting files. Each file's role is worked
 * out from its name and first bytes, captions are matched to their video, and
 * a "Files found" checklist shows what was decided and why, with a fix for
 * anything the app couldn't decide. Then each video uploads with its captions;
 * captions that can't be placed yet wait for the transcript and place
 * themselves by matching words (server: metadata.pendingScript).
 */

type Status = "ready" | "uploading" | "done" | "waiting" | "error";

interface Item {
  key: string;
  file: File;
  found: Classified;
  /** Left out by the user (or because another file already fills its place). */
  skip: boolean;
  /** Can't be uploaded at all (too long, unsupported, or not read yet). */
  blocked: boolean;
  /** For supporting files: which video (index into the videos list), or null if the user must choose. */
  video: number | null;
  matchWhy?: MatchReason;
  /** For videos: an optional start timecode typed in the checklist. */
  startTimecode: string;
  /** A FrameRateId the person chose; "" = read it from the video. */
  frameRate: string;
  status: Status;
  progress: number;
  /** While uploading: paused by the person, or what the connection is doing. */
  paused?: boolean;
  note?: UploadNote;
  message?: string;
  durationS?: number;
  /** For uploaded videos: the library file, and whether its captions are already placed (so the cast is ready). */
  fileId?: number;
  castReady?: boolean;
}

const HEAD_BYTES = 64 * 1024;
const MAX_MINUTES = MAX_MEDIA_SECONDS / 60;
/** Attachments: kept with the project, not read (yet). Same limit as the server's. */
const MAX_ATTACHMENT_BYTES = 200 * 1024 * 1024;
const isAttachment = (it: { found: { role: string } }) => it.found.role === "screenplay" || it.found.role === "unknown";

function reasonText(r: ClassifyReason, cues?: number): string {
  switch (r) {
    case "video": return tx("Video");
    case "audio": return tx("Audio");
    case "pdf": return tx("Screenplay (PDF)");
    case "fdx": return tx("Screenplay (Final Draft)");
    case "fountain": return tx("Screenplay (Fountain)");
    case "srt": return tx("SRT captions, {{n}}+ timed lines", { n: cues ?? 0 });
    case "premiere": return tx("Premiere transcript, {{n}}+ timed lines", { n: cues ?? 0 });
    case "vtt": return tx("WebVTT captions, {{n}}+ timed lines", { n: cues ?? 0 });
    case "scc": return tx("SCC broadcast captions, {{n}}+ timed lines", { n: cues ?? 0 });
    case "noTimecodes": return tx("Text without timecodes: kept with the project as an attachment");
    default: return tx("Not read by NarrateCue yet: kept with the project as an attachment");
  }
}

function matchText(r?: MatchReason): string {
  switch (r) {
    case "sameName": return tx("same name as the video");
    case "closeName": return tx("name close to the video's");
    case "onlyVideo": return tx("the only video in this drop");
    case "noVideo": return tx("no video in this drop");
    case "choose": return tx("several videos fit: choose one");
    default: return "";
  }
}

function mediaDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = file.type.startsWith("audio/") ? document.createElement("audio") : document.createElement("video");
    el.preload = "metadata";
    el.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(el.duration); };
    el.onerror = () => { URL.revokeObjectURL(url); reject(new Error(tx("Could not read this media file."))); };
    el.src = url;
  });
}

/** `embedded`: no card of its own (it sits inside the home page's welcome panel). */
export function MediaDropzone({ embedded = false }: { embedded?: boolean } = {}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [announce, setAnnounce] = useState("");
  /** Videos shown in a preview from this computer (opens by itself when the upload starts). */
  const [watching, setWatching] = useState<Set<string>>(new Set());
  const watch = (key: string, on: boolean) => setWatching((prev) => { const n = new Set(prev); if (on) n.add(key); else n.delete(key); return n; });
  /** Pause and Resume, per uploading video. */
  const pausers = useRef<Record<string, UploadPauser>>({});

  const videos = useMemo(() => items.filter((i) => (i.found.role === "video" || i.found.role === "audio") && !i.skip), [items]);
  const videoIndex = (it: Item) => videos.findIndex((v) => v.key === it.key);

  /** Re-match captions to videos and leave out a second caption file for the same video. */
  const rematch = (list: Item[]): Item[] => {
    const vids = list.filter((i) => (i.found.role === "video" || i.found.role === "audio") && !i.skip);
    const names = vids.map((v) => v.file.name);
    const taken = new Set<number>();
    return list.map((it) => {
      if (isAttachment(it)) {
        if (it.skip) return it;
        const keep = it.video !== null && it.video < vids.length && it.matchWhy === undefined;
        const m = keep ? { video: it.video, why: undefined } : matchToVideo(it.file.name, names);
        return { ...it, video: m.video, matchWhy: m.why as MatchReason | undefined };
      }
      if (it.found.role !== "captions") return it;
      const keepChoice = it.video !== null && it.video < vids.length && it.matchWhy === undefined;
      const m = keepChoice ? { video: it.video, why: undefined } : matchToVideo(it.file.name, names);
      const next = { ...it, video: m.video, matchWhy: m.why as MatchReason | undefined };
      if (!next.skip && next.video !== null) {
        if (taken.has(next.video)) return { ...next, skip: true, message: tx("Another caption file already goes with this video") };
        taken.add(next.video);
      }
      return next;
    });
  };

  const onDrop = useCallback(async (dropped: File[]) => {
    if (!dropped.length) return;
    const added: Item[] = [];
    for (const file of dropped) {
      const head = needsHead(file.name) ? await file.slice(0, HEAD_BYTES).text().catch(() => "") : undefined;
      const found = classify({ name: file.name, size: file.size, type: file.type, head });
      const item: Item = { key: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`, file, found, skip: false, blocked: false, video: null, startTimecode: "", frameRate: "", status: "ready", progress: 0 };
      if (found.role === "video" || found.role === "audio") {
        const valid = validateFile(file);
        if (!valid.valid) { item.skip = item.blocked = true; item.message = valid.error; }
        else {
          try {
            item.durationS = await mediaDuration(file);
            if (item.durationS > MAX_MINUTES * 60) { item.skip = item.blocked = true; item.message = tx("Longer than 15 minutes"); }
          } catch (e) { item.skip = item.blocked = true; item.message = friendlyError(e); }
        }
      }
      // Files the app doesn't read are kept with the project (owner, Dec 6, 2026).
      if ((found.role === "screenplay" || found.role === "unknown") && file.size > MAX_ATTACHMENT_BYTES) {
        item.skip = item.blocked = true;
        item.message = tx("Too large to keep with the project (200 MB at most)");
      }
      added.push(item);
    }
    setItems((prev) => {
      const next = rematch([...prev, ...added]);
      setAnnounce(tx("{{n}} file(s) added. Check the list below.", { n: added.length }));
      return next;
    });
  }, []);

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({ onDrop, multiple: true, noClick: items.length > 0, disabled: busy });

  const update = (key: string, patch: Partial<Item>, again = false) =>
    setItems((prev) => {
      const next = prev.map((i) => (i.key === key ? { ...i, ...patch } : i));
      return again ? rematch(next) : next;
    });
  const remove = (key: string) => setItems((prev) => rematch(prev.filter((i) => i.key !== key)));
  const clear = () => { setItems([]); setAnnounce(""); setWatching(new Set()); };
  /** The Cast window, opened by itself after a video and its captions are in, or from a button. */
  const [castFor, setCastFor] = useState<number | null>(null);

  const ready = videos.filter((v) => v.status === "ready");
  /** Every video is uploaded (or failed) and nothing is left to send. */
  const finished = !busy && ready.length === 0 && videos.some((v) => v.status === "done");
  const unassigned = items.filter((i) => (i.found.role === "captions" || isAttachment(i)) && !i.skip && i.video === null);

  const start = async () => {
    setBusy(true);
    let ok = 0;
    const castReady: number[] = [];
    for (const v of ready) {
      const vi = videoIndex(v);
      const captions = items.find((i) => i.found.role === "captions" && !i.skip && i.video === vi);
      update(v.key, { status: "uploading", progress: 0 });
      if (ready.length === 1) watch(v.key, true);
      if (captions) update(captions.key, { status: "uploading" });
      setAnnounce(tx("Uploading {{name}}", { name: v.file.name }));
      try {
        // In pieces: a dropped connection only loses the piece on its way (roadmap P1b).
        const pauser = (pausers.current[v.key] = new UploadPauser());
        const out = await uploadResumable(
          v.file,
          { scriptFile: captions?.file, startTimecode: v.startTimecode.trim() || undefined, frameRate: v.frameRate || undefined },
          (pct, note) => update(v.key, { progress: pct, note }),
          pauser,
        );
        delete pausers.current[v.key];
        // Captions that came with the video are its transcript: no paid
        // transcription then (owner, Dec 6, 2026). Without captions, it transcribes in the background.
        if (!captions) await fetch(`/api/files/${out.id}/transcribe`, { method: "POST" }).catch(() => undefined);
        const placed = !!captions && !out.scriptPending;
        if (placed) castReady.push(out.id);
        update(v.key, {
          status: "done", progress: 100, paused: false, note: null, fileId: out.id, castReady: placed,
          message: placed ? tx("In your library. Its captions are its transcript (no paid transcription), so the cast is ready to check.")
            : captions ? tx("In your library. Its captions need the video's start timecode: use Finish script import on its card.")
            : tx("In your library. Transcription is running."),
        });
        if (captions) {
          update(captions.key, out.scriptPending
            ? { status: "waiting", message: tx("Waiting for the start timecode (Finish script import on the video's card).") }
            : { status: "done", message: tx("Applied.") });
        }
        // Files kept with the project.
        for (const a of items.filter((i) => isAttachment(i) && !i.skip && i.video === vi)) {
          update(a.key, { status: "uploading" });
          try {
            const af = new FormData();
            af.append("file", a.file);
            const r = await fetch(`/api/files/${out.id}/attachments`, { method: "POST", body: af, credentials: "include" });
            if (!r.ok) throw new Error(String((await r.json().catch(() => ({}))).error ?? r.status));
            update(a.key, { status: "done", message: tx("Kept with the project.") });
          } catch (e) {
            update(a.key, { status: "error", message: friendlyError(e) });
          }
        }
        ok++;
      } catch (e) {
        delete pausers.current[v.key];
        const message = friendlyError(e);
        update(v.key, { status: "error", paused: false, note: null, message });
        if (captions) update(captions.key, { status: "ready" });
        setAnnounce(tx("{{name}} failed: {{message}}", { name: v.file.name, message }));
      }
    }
    setBusy(false);
    queryClient.invalidateQueries({ queryKey: ["/api/files"] });
    queryClient.invalidateQueries({ queryKey: ["/api/storage/usage"] });
    if (ok) {
      toast({ title: tx("Added to your library"), description: tx("{{n}} video(s) uploaded. Each one says what happens next.", { n: ok }) });
      setAnnounce(tx("{{n}} video(s) uploaded.", { n: ok }));
    }
    // One video with its captions placed: go straight to checking its cast.
    if (castReady.length === 1) setCastFor(castReady[0]);
  };

  const icon = (it: Item) => {
    const cls = "h-5 w-5 shrink-0";
    if (it.found.role === "video") return <FileVideo className={`${cls} text-brand-blue-strong`} aria-hidden="true" />;
    if (it.found.role === "audio") return <FileAudio className={`${cls} text-brand-blue-strong`} aria-hidden="true" />;
    if (it.found.role === "captions") return <FileText className={`${cls} text-brand-orange-strong`} aria-hidden="true" />;
    if (it.found.role === "screenplay") return <ScrollText className={`${cls} text-gray-500`} aria-hidden="true" />;
    return <FileQuestion className={`${cls} text-gray-400`} aria-hidden="true" />;
  };

  const noteText = (it: Item): string => {
    if (it.paused) return tx("Paused. Pick Resume to go on; what was sent is kept for a day.");
    switch (it.note) {
      case "retrying": return tx("Connection lost: trying again…");
      case "offline": return tx("You're offline: the upload goes on when the connection is back.");
      case "resumed": return tx("Continuing an upload that stopped earlier.");
      case "finishing": return tx("Putting the pieces together and checking the file…");
      default: return "";
    }
  };

  const statusBadge = (it: Item) => {
    if (it.status === "uploading" && it.paused) return <span className="flex items-center gap-1 text-xs text-amber-700"><Pause className="h-3.5 w-3.5" aria-hidden="true" />{tx("Paused at {{n}}%", { n: it.progress })}</span>;
    if (it.status === "uploading") return <span className="flex items-center gap-1 text-xs text-brand-blue-strong"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />{it.progress ? `${it.progress}%` : tx("Uploading")}</span>;
    if (it.status === "done") return <span className="flex items-center gap-1 text-xs text-green-700"><CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />{tx("Done")}</span>;
    if (it.status === "waiting") return <span className="text-xs text-amber-700">{tx("Waiting for transcript")}</span>;
    if (it.status === "error") return <span className="flex items-center gap-1 text-xs text-red-700"><AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />{tx("Failed")}</span>;
    if (it.skip) return <span className="text-xs text-gray-500">{tx("Not uploaded")}</span>;
    return null;
  };

  const roleLine = (it: Item) => {
    const parts = [reasonText(it.found.why, it.found.cues)];
    if (it.durationS) parts.push(`${Math.floor(it.durationS / 60)}:${String(Math.round(it.durationS % 60)).padStart(2, "0")}`);
    parts.push(formatFileSize(it.file.size));
    return parts.join(" · ");
  };

  const strip = (
    <div
      {...getRootProps()}
      className={`flex items-center gap-4 border-2 border-dashed rounded-xl px-5 py-4 transition-colors ${items.length ? "" : "cursor-pointer"} ${
        isDragActive ? "border-brand-blue bg-blue-50" : "border-gray-300 bg-white hover:border-brand-blue hover:bg-blue-50/40"
      } ${busy ? "pointer-events-none opacity-50" : ""}`}
    >
      <input {...getInputProps()} aria-label={tx("Choose a video and its files")} />
      <div className="w-12 h-12 shrink-0 rounded-full bg-brand-tint flex items-center justify-center" aria-hidden="true">
        <Upload className="w-6 h-6 text-brand-blue-strong" />
      </div>
      <div className="min-w-0 flex-1 text-left">
        <h3 className="font-medium text-gray-900">{isDragActive ? tx("Drop your files here") : tx("Upload video")}</h3>
        <p className="text-sm text-gray-600">
          {items.length ? tx("Drop more files here, or") : tx("Drop the video and its captions together, or click to choose them.")}
          {items.length > 0 && (
            <> <button type="button" onClick={open} className="font-medium text-brand-blue-strong underline">{tx("choose files")}</button></>
          )}
        </p>
        <p className="text-xs text-gray-500 mt-0.5">{tx("Video: MP4, MOV, AVI, MP3, WAV or OGG · up to 2 GB and 15 minutes. Captions: SRT or a Premiere text export.")}</p>
      </div>
    </div>
  );

  return (
    <Card className={embedded ? "border-0 shadow-none bg-transparent" : "shadow-sm border border-gray-200"}>
      <CardContent className={embedded ? "p-0" : "p-4"}>
        <div className="space-y-4">
          {strip}
          <div className="sr-only" role="status" aria-live="polite">{announce}</div>

          {items.length > 0 && (
            <section aria-labelledby="files-found" className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 id="files-found" className="font-medium text-gray-900">{tx("Files found")}</h3>
                {!busy && <Button variant="ghost" size="sm" onClick={clear}>{tx("Clear")}</Button>}
              </div>
              <ul className="space-y-3">
                {items.map((it) => {
                  const isMedia = it.found.role === "video" || it.found.role === "audio";
                  const hasCaptions = isMedia && items.some((c) => c.found.role === "captions" && !c.skip && c.video === videoIndex(it));
                  return (
                    <li key={it.key} className={`rounded-lg border p-3 ${it.skip ? "border-gray-100 bg-gray-50" : "border-gray-200"}`}>
                      <div className="flex items-start gap-3">
                        {icon(it)}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-gray-900" title={it.file.name}>{it.file.name}</span>
                            {statusBadge(it)}
                          </div>
                          <p className="text-xs text-gray-600">{roleLine(it)}</p>

                          {it.found.role === "captions" && !it.skip && (
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-700">
                              {videos.length > 1 || it.video === null ? (
                                <label className="flex items-center gap-1">
                                  {tx("Goes with")}
                                  <select
                                    className="rounded border border-gray-300 px-1 py-0.5"
                                    value={it.video ?? ""}
                                    disabled={busy}
                                    onChange={(e) => update(it.key, { video: e.target.value === "" ? null : Number(e.target.value), matchWhy: undefined }, true)}
                                  >
                                    <option value="">{tx("Choose a video")}</option>
                                    {videos.map((v, i) => <option key={v.key} value={i}>{v.file.name}</option>)}
                                  </select>
                                </label>
                              ) : (
                                <span>{tx("Goes with {{name}}", { name: videos[it.video]?.file.name ?? "" })}</span>
                              )}
                              {it.matchWhy && <span className="text-gray-500">({matchText(it.matchWhy)})</span>}
                            </div>
                          )}

                          {isAttachment(it) && !it.skip && (
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-700">
                              <label className="flex items-center gap-1">
                                {tx("Keep with")}
                                <select
                                  className="rounded border border-gray-300 px-1 py-0.5"
                                  value={it.video ?? ""}
                                  disabled={busy || it.status !== "ready"}
                                  onChange={(e) => update(it.key, { video: e.target.value === "" ? null : Number(e.target.value), matchWhy: undefined }, true)}
                                >
                                  <option value="">{tx("Choose a video")}</option>
                                  {videos.map((v, i) => <option key={v.key} value={i}>{v.file.name}</option>)}
                                </select>
                              </label>
                              {it.found.role === "screenplay" && <span className="text-gray-500">{tx("Screenplays will help the AI describe scenes soon.")}</span>}
                            </div>
                          )}

                          {isMedia && !it.skip && it.status === "ready" && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-700">
                              <label className="flex items-center gap-2">
                                {tx("Frame rate")}
                                <FrameRateSelect value={it.frameRate} onChange={(v) => update(it.key, { frameRate: v })} emptyLabel={tx("Read from the video")} disabled={busy} />
                              </label>
                              <label className="flex items-center gap-2">
                                {tx("Start timecode (optional)")}
                                <Input
                                  value={it.startTimecode}
                                  onChange={(e) => update(it.key, { startTimecode: e.target.value })}
                                  placeholder="00:00:00:00"
                                  className="h-7 w-36 text-xs"
                                  disabled={busy}
                                />
                              </label>
                              <span className="text-gray-500">
                                {hasCaptions
                                  ? tx("The timecode on the first frame. Leave it empty and the app reads it from the video, or finds it from the words.")
                                  : tx("The timecode on the first frame, as your editing tool shows it. Leave it empty to read it from the video.")}
                              </span>
                            </div>
                          )}

                          {it.status === "uploading" && isMedia && (
                            <div className="mt-2 flex items-center gap-2">
                              <Progress value={it.progress} className="h-1.5 flex-1" aria-label={tx("Upload progress for {{name}}", { name: it.file.name })} />
                              {it.note !== "finishing" && pausers.current[it.key] && (
                                <Button
                                  variant="outline" size="sm" className="h-7 px-2 text-xs"
                                  onClick={() => {
                                    const p = pausers.current[it.key];
                                    if (!p) return;
                                    if (it.paused) p.resume(); else p.pause();
                                    update(it.key, { paused: !it.paused });
                                  }}
                                  data-testid="upload-pause"
                                >
                                  {it.paused ? <Play className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="mr-1 h-3.5 w-3.5" aria-hidden="true" />}
                                  {it.paused ? tx("Resume") : tx("Pause")}
                                </Button>
                              )}
                            </div>
                          )}
                          {it.status === "uploading" && isMedia && noteText(it) && <p className="mt-1 text-xs text-gray-600" aria-live="polite">{noteText(it)}</p>}
                          {it.message && <p className={`mt-1 text-xs ${it.status === "error" ? "text-red-700" : "text-gray-600"}`}>{it.message}</p>}
                          {isMedia && !it.skip && (
                            <>
                              <Button
                                variant="ghost" size="sm" className="mt-1 h-7 px-2 text-xs"
                                aria-expanded={watching.has(it.key)}
                                onClick={() => watch(it.key, !watching.has(it.key))}
                                data-testid="local-preview-toggle"
                              >
                                {watching.has(it.key) ? <EyeOff className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="mr-1 h-3.5 w-3.5" aria-hidden="true" />}
                                {watching.has(it.key) ? tx("Hide preview") : it.found.role === "audio" ? tx("Listen here") : tx("Watch here")}
                              </Button>
                              {watching.has(it.key) && <LocalPreview file={it.file} />}
                            </>
                          )}
                        </div>

                        {!busy && it.status !== "done" && it.status !== "waiting" && (
                          <div className="flex shrink-0 items-center gap-1">
                            {it.status === "error" && isMedia && !it.blocked && (
                              <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => update(it.key, { status: "ready", progress: 0, message: tx("Pick Add to library: the upload continues where it stopped.") })}>
                                <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{tx("Try again")}
                              </Button>
                            )}
                            {!it.blocked && (
                              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => update(it.key, { skip: !it.skip, message: undefined, matchWhy: undefined, video: it.skip ? null : it.video }, true)}>
                                {it.skip ? tx("Include") : tx("Leave out")}
                              </Button>
                            )}
                            <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => remove(it.key)} aria-label={tx("Remove {{name}} from the list", { name: it.file.name })}>
                              <X className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {finished ? (
                <div className="mt-4 rounded-md border border-green-200 bg-green-50 p-3" data-testid="drop-finished">
                  <p className="text-sm font-medium text-green-800">{tx("All set. Next, check the cast, then open the editor.")}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {videos.filter((v) => v.fileId).map((v) => (
                      <span key={v.key} className="flex flex-wrap items-center gap-2">
                        {v.castReady && (
                          <Button size="sm" onClick={() => setCastFor(v.fileId!)} aria-label={tx("Check the cast for {{name}}", { name: v.file.name })}>
                            <Users className="mr-1 h-4 w-4" aria-hidden="true" />{tx("Check the cast")}
                          </Button>
                        )}
                        <Link href={`/enhanced-script-editor/${v.fileId}`}>
                          <Button size="sm" variant="outline" aria-label={tx("Open editor for {{filename}}", { filename: v.file.name })}>
                            <Edit className="mr-1 h-4 w-4" aria-hidden="true" />{tx("Open editor")}
                          </Button>
                        </Link>
                      </span>
                    ))}
                    <Button size="sm" variant="ghost" onClick={clear}>{tx("Upload more files")}</Button>
                  </div>
                </div>
              ) : (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button onClick={start} disabled={busy || ready.length === 0 || unassigned.length > 0}>
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="mr-2 h-4 w-4" aria-hidden="true" />}
                  {ready.length > 1 ? tx("Add {{n}} videos to the library", { n: ready.length }) : tx("Add to library")}
                </Button>
                {ready.length === 0 && !busy && videos.every((v) => v.status !== "ready") && items.every((i) => i.status === "ready") && (
                  <span className="text-sm text-gray-600">{tx("Add a video to upload.")}</span>
                )}
                {unassigned.length > 0 && <span className="text-sm text-amber-700">{tx("Choose which video each file goes with.")}</span>}
              </div>
              )}
            </section>
          )}
        </div>
      </CardContent>
      {castFor !== null && <LibraryCast key={castFor} fileId={castFor} onDone={() => setCastFor(null)} />}
    </Card>
  );
}
