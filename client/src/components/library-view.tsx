import { useState, useRef, useCallback, useEffect } from "react";
import { friendlyError } from "@shared/friendly-error";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { FileVideo, FileAudio, Users, Play, Upload, Edit, Loader2, Trash2, FileText, FileCheck, Clapperboard, PackageCheck } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Link } from "wouter";
import { MediaExpiryNotice } from "@/components/media-expiry-notice";
import { LibraryCast } from "@/components/cast-and-approvals";
import { LibraryAuto } from "@/components/auto-run";
import { LibraryPreview } from "@/components/library-preview";
import type { MediaStatus } from "@shared/media-retention";

import { t as tx } from "@/i18n";
import { elapsedClock } from "@shared/timecode";
import { DemoPicker } from "@/components/demo-picker";
import type { ProjectProgress } from "@shared/project-progress";
import { ProjectProgressBar, DoneMark, progressBadge } from "@/components/project-progress";
import { ProjectClockDialog } from "@/components/project-clock-dialog";
import { PublishPackDialog } from "@/components/publish-pack-dialog";
import { ProjectAttachments, type AttachmentInfo } from "@/components/project-attachments";
interface LibraryFile {
  id: number;
  filename: string;
  status: string;
  transcript?: Array<{ start: number; end: number; text: string; speaker?: string }>;
  thumbnailMap?: Record<string, string>;
  hasCustomTranscript: boolean;
  mimeType: string;
  size: number;
  processingProgress?: number | null;
  startTimecode?: string | null;
  frameRate?: string | null;
  timecodeSource?: string | null;
  metadata?: { duration?: number; transcribeError?: string; language?: string | null; transcribedWith?: string; attachments?: AttachmentInfo[]; demo?: { demo: string; credit: string; usOnly: boolean } };
  createdAt: string;
  media?: MediaStatus;
  ownerName?: string; // only in the owner's view: whose project it is
  progress?: ProjectProgress;
}
type LibraryFilter = "all" | "in_progress" | "done";
const FILTER_STORE = "narratecue-library-filter";

export function LibraryView() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingScript, setUploadingScript] = useState<number | null>(null);
  // The Cast window opens here, over the Library; closing or saving it stays on this page.
  const [castFor, setCastFor] = useState<number | null>(null);
  const [packFor, setPackFor] = useState<LibraryFile | null>(null);
  // Projects whose editor Auto is still preparing: their "Open editor" waits.
  const [preparing, setPreparing] = useState<ReadonlySet<number>>(() => new Set());
  const setBusy = useCallback((id: number, busy: boolean) => {
    setPreparing((prev) => {
      if (prev.has(id) === busy) return prev;
      const next = new Set(prev);
      if (busy) next.add(id); else next.delete(id);
      return next;
    });
  }, []);
  const closeCast = useCallback(() => {
    setCastFor(null);
    queryClient.invalidateQueries({ queryKey: ['/api/files'] }); // speaker count on the card
  }, [queryClient]);
  /** A script whose times need the video's start timecode (asked for, then sent again). */
  // "Timecode and frame rate" for one project.
  const [clockFor, setClockFor] = useState<LibraryFile | null>(null);
  const [askTimecode, setAskTimecode] = useState<{ fileId: number; scriptFile?: File; message: string } | null>(null);
  const [timecode, setTimecode] = useState("");

  // The editor's Auto button comes back here (/?auto=<project>): Auto runs on the
  // project's card, and the editor opens once every line is voiced.
  const [autoFor] = useState<number | null>(() => {
    const n = Number(new URLSearchParams(window.location.search).get("auto"));
    return Number.isInteger(n) && n > 0 ? n : null;
  });
  useEffect(() => {
    if (autoFor === null) return;
    window.history.replaceState(null, "", window.location.pathname); // a reload doesn't ask again
    const t = setTimeout(() => document.getElementById(`project-${autoFor}`)?.scrollIntoView({ block: "center" }), 300);
    return () => clearTimeout(t);
  }, [autoFor]);

  // Demo projects: pick one of three short films with dialogue and cast (no upload, no cost).
  const [demoPickerOpen, setDemoPickerOpen] = useState(false);
  const demoButton = (variant: "default" | "outline") => (
    <Button size="sm" variant={variant} onClick={() => setDemoPickerOpen(true)}
      title={tx("Pick a short film (Tears of Steel, Sintel or Night of the Living Dead) to try the app")}>
      <Clapperboard className="w-4 h-4 mr-1.5" aria-hidden="true" />
      {tx("Add a demo project")}
    </Button>
  );

  const { data: files = [], isLoading } = useQuery<LibraryFile[]>({
    queryKey: ['/api/files'],
    // While a transcription runs (minutes, on the server), check back every few seconds.
    refetchInterval: (query) =>
      (query.state.data as LibraryFile[] | undefined)?.some((f) => f.status === 'transcribing') ? 4000 : false,
  });
  // Project management (owner, Dec 7, 2026): All / In progress / Done, remembered in the browser.
  // Storage can be blocked by browser policy: then the filter simply isn't remembered (audit A-001).
  const [filter, setFilter] = useState<LibraryFilter>(() => {
    try { const v = localStorage.getItem(FILTER_STORE); return v === "in_progress" || v === "done" ? v : "all"; } catch { return "all"; }
  });
  useEffect(() => { try { localStorage.setItem(FILTER_STORE, filter); } catch { /* not remembered */ } }, [filter]);
  const isDone = (f: LibraryFile) => f.progress?.stage === "done";
  const doneCount = files.filter(isDone).length;
  const shownFiles = filter === "all" ? files : files.filter((f) => (filter === "done") === isDone(f));

  const retryTranscription = useMutation({
    mutationFn: async (fileId: number) => {
      const res = await fetch(`/api/files/${fileId}/transcribe`, { method: 'POST' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not start transcription');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/files'] }),
    onError: (error: Error) => toast({ title: tx("Transcription didn't start"), description: friendlyError(error), variant: "destructive" }),
  });

  const deleteFileMutation = useMutation({
    mutationFn: async (fileId: number) => {
      const response = await apiRequest('DELETE', `/api/files/${fileId}`);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: tx("File deleted"),
        description: tx("File has been removed from library"),
      });
      queryClient.invalidateQueries({ queryKey: ['/api/files'] });
    },
    onError: (error: Error) => {
      toast({
        title: tx("Delete failed"),
        description: friendlyError(error),
        variant: "destructive",
      });
    },
  });

  const uploadScriptMutation = useMutation({
    mutationFn: async ({ fileId, scriptFile, startTimecode }: { fileId: number; scriptFile?: File; startTimecode?: string }) => {
      // No file: the script that came with the video and is waiting on the project.
      let response: Response;
      if (scriptFile) {
        const formData = new FormData();
        if (startTimecode) formData.append('startTimecode', startTimecode);
        formData.append('scriptFile', scriptFile);
        response = await fetch(`/api/files/${fileId}/upload-script`, { method: 'POST', body: formData });
      } else {
        response = await fetch(`/api/files/${fileId}/pending-script`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ startTimecode }),
        });
      }
      const out = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw Object.assign(new Error(out.error || 'Upload failed'), { needsStartTimecode: !!out.needsStartTimecode, suggested: out.suggestedStartTimecode as string | undefined, fileId, scriptFile });
      }
      return out as { lines: number; speakers: string[]; offsetMs: number; offsetFrom: string; startTimecode: string | null; carriedDescriptions: number; leftOut?: { before: number; after: number }; drift?: { captionsFps: string; videoFps: string } | null };
    },
    onSuccess: (out) => {
      // A short summary: counts, a few names, where the video starts. The cast dialog has the full list.
      const names = out.speakers.slice(0, 4).join(', ') + (out.speakers.length > 4 ? ' ' + tx("and {{n}} more", { n: out.speakers.length - 4 }) : '');
      const how = out.offsetFrom === 'video' ? tx("from the video's own timecode") : out.offsetFrom === 'project' ? tx("from the project's timecode") : out.offsetFrom === 'matched' ? tx("found by matching the words") : tx("as you typed it");
      const parts = [
        tx("{{lines}} lines, {{n}} speakers", { lines: out.lines, n: out.speakers.length }) + (names ? `: ${names}.` : '.'),
        out.offsetMs ? tx("Starts at {{tc}} ({{how}}).", { tc: out.startTimecode ?? '00:00:00:00', how }) : '',
        out.leftOut?.after ? tx("{{n}} line(s) after the video's end were left out.", { n: out.leftOut.after }) : '',
        out.leftOut?.before ? tx("{{n}} line(s) before the video's first frame were left out.", { n: out.leftOut.before }) : '',
        out.carriedDescriptions ? tx("{{n}} written description(s) kept.", { n: out.carriedDescriptions }) : '',
        out.drift ? tx("Caption times adjusted from {{from}} to {{to}} fps (see the card to undo).", { from: out.drift.captionsFps, to: out.drift.videoFps }) : '',
        tx("Next: check the cast and approve it."),
      ].filter(Boolean);
      toast({ title: tx("Script applied"), description: parts.join(' ') });
      queryClient.invalidateQueries({ queryKey: ['/api/files'] });
      setUploadingScript(null);
      setAskTimecode(null);
    },
    onError: (error: Error & { needsStartTimecode?: boolean; suggested?: string; fileId?: number; scriptFile?: File }) => {
      setUploadingScript(null);
      if (error.needsStartTimecode && error.fileId) {
        if (error.suggested) setTimecode(error.suggested);
        setAskTimecode({ fileId: error.fileId, scriptFile: error.scriptFile, message: error.message });
        return;
      }
      toast({
        title: tx("Script not applied"),
        description: friendlyError(error),
        variant: "destructive",
      });
    },
  });

  // A caption drift fix: undo it (the script's own times come back) or keep it (the notice goes).
  const driftFixMutation = useMutation({
    mutationFn: async ({ fileId, action }: { fileId: number; action: 'undo' | 'keep' }) => {
      const response = await fetch(`/api/files/${fileId}/drift-fix/${action}`, { method: 'POST' });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(out.error || 'Request failed');
      return action;
    },
    onSuccess: (action) => {
      if (action === 'undo') toast({ title: tx("Timing fix undone"), description: tx("The lines are back at the times in the caption file.") });
      queryClient.invalidateQueries({ queryKey: ['/api/files'] });
    },
    onError: (error: Error) => toast({ title: tx("Couldn't change the timing"), description: friendlyError(error), variant: "destructive" }),
  });

  const handleUploadScript = (fileId: number) => {
    setUploadingScript(fileId);
    fileInputRef.current?.click();
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && uploadingScript) {
      if (!file.name.endsWith('.txt') && !file.name.endsWith('.srt')) {
        toast({
          title: tx("Invalid file type"),
          description: tx("Please upload a .txt or .srt file"),
          variant: "destructive",
        });
        return;
      }
      
      uploadScriptMutation.mutate({ fileId: uploadingScript, scriptFile: file });
    }
    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDuration = (seconds: number): string => elapsedClock(Math.round(seconds) * 1000); // 132.024 s -> "2:12"

  const getStatusBadge = (status: string) => {
    const statusMap = {
      uploaded: { label: tx("Uploaded"), variant: "secondary" as const },
      transcribing: { label: tx("Transcribing"), variant: "default" as const },
      transcribed: { label: tx("Transcribed"), variant: "outline" as const },
      speakers_detected: { label: tx("Transcribed"), variant: "outline" as const },
      speakers_validated: { label: tx("Transcribed"), variant: "outline" as const },
      completed: { label: tx("Complete"), variant: "default" as const },
      failed: { label: tx("Failed"), variant: "destructive" as const },
    };
    
    const config = statusMap[status as keyof typeof statusMap] || { label: status, variant: "secondary" as const };
    return <Badge variant={config.variant}>{config.label}</Badge>;
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin" />
        <span className="ml-2">{tx("Loading library...")}</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-brand-night">{tx("Your video library")}</h2>
          <p className="text-sm text-gray-600">{tx("Find your videos and work on their audio descriptions.")}</p>
        </div>
        <div className="flex items-center gap-3">
          {files.length > 0 && demoButton("outline")}
          <p className="text-sm text-gray-600">{files.length} {files.length === 1 ? tx("video") : tx("videos")}</p>
        </div>
      </div>

      {files.length > 0 && (
        <div role="radiogroup" aria-label={tx("Show projects")} className="inline-flex gap-1 rounded-md bg-gray-100 p-1" data-testid="library-filter">
          {([
            ["all", tx("All"), files.length],
            ["in_progress", tx("In progress"), files.length - doneCount],
            ["done", tx("Done"), doneCount],
          ] as [LibraryFilter, string, number][]).map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={filter === id}
              data-testid={`library-filter-${id}`}
              onClick={() => setFilter(id)}
              className={`min-h-9 rounded px-3 text-sm font-medium ${filter === id ? "bg-white text-brand-night shadow-sm" : "text-gray-600 hover:bg-white/60"}`}
            >
              {label} <span className="text-gray-500">({n})</span>
            </button>
          ))}
        </div>
      )}
      {files.length > 0 && shownFiles.length === 0 && (
        <p className="text-sm text-gray-600" data-testid="library-filter-empty">
          {filter === "done" ? tx("No finished projects yet. A project is done once you click Finalize in its editor.") : tx("Everything here is done.")}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {shownFiles.map((file) => (
          <Card key={file.id} id={`project-${file.id}`} className="group overflow-hidden rounded-2xl border-gray-200 shadow-sm transition-shadow hover:shadow-md">
            <div className="relative">
              <LibraryPreview fileId={file.id} title={file.filename} isAudio={!file.mimeType.startsWith('video')} />
              {isDone(file) && <DoneMark />}
            </div>

            <CardHeader className="pb-2 pt-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {file.mimeType.startsWith('video') ? (
                    <FileVideo className="w-4 h-4 shrink-0 text-brand-blue-strong" aria-hidden="true" />
                  ) : (
                    <FileAudio className="w-4 h-4 shrink-0 text-green-600" aria-hidden="true" />
                  )}
                  <CardTitle className="truncate text-base font-semibold text-brand-night" title={file.filename}>
                    {file.filename}
                  </CardTitle>
                </div>
                {(file.progress && file.progress.stage !== "no_descriptions" && progressBadge(file.progress)) || getStatusBadge(file.status)}
              </div>
              {/* One quiet line of facts */}
              <p className="text-xs text-gray-600">
                {[
                  file.metadata?.duration ? formatDuration(file.metadata.duration) : null,
                  formatFileSize(file.size),
                  (() => {
                    const n = new Set((file.transcript ?? []).map((l) => l.speaker).filter(Boolean)).size;
                    return n > 0 ? `${n} speaker${n !== 1 ? 's' : ''}` : null;
                  })(),
                  file.hasCustomTranscript ? 'Your script' : 'Auto transcript',
                  file.ownerName ? `By ${file.ownerName}` : null,
                ].filter(Boolean).join(' · ')}
              </p>
              {file.progress && file.progress.descriptions > 0 && <ProjectProgressBar progress={file.progress} />}
            </CardHeader>

            <CardContent className="space-y-3">
              <MediaExpiryNotice media={file.media} />
              {file.metadata?.demo && (
                <p className="text-xs text-gray-500">
                  <span className="font-medium text-gray-700">{tx("Demo project.")}</span> {file.metadata.demo.credit}
                  {file.metadata.demo.usOnly && <> {tx("Shown in the US only: ask before using it in a demo elsewhere.")}</>}
                </p>
              )}

              <p className="flex flex-wrap items-center gap-x-2 text-xs text-gray-600 dark:text-gray-400">
                <span>
                  {file.frameRate
                    ? tx("Timecode {{tc}} · {{rate}} fps", { tc: file.startTimecode ?? '00:00:00:00', rate: file.frameRate.replace('df', ' DF') })
                    : tx("Timecode not set")}
                </span>
                <button type="button" className="underline" onClick={() => setClockFor(file)} aria-label={tx("Timecode and frame rate for {{filename}}", { filename: file.filename })}>
                  {file.frameRate ? tx("Change") : tx("Set")}
                </button>
              </p>

              {file.status === 'transcribing' && (
                <div className="flex items-center gap-2 text-xs text-gray-600" role="status">
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  {tx("Transcribing…")} {file.processingProgress ? `${file.processingProgress}%` : ''}
                </div>
              )}
              {file.status === 'failed' && (
                <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800" role="alert">
                  <p>{tx("Transcription failed.")} {file.metadata?.transcribeError ? friendlyError(file.metadata.transcribeError) : tx("Try again.")}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2 h-7"
                    onClick={() => retryTranscription.mutate(file.id)}
                    disabled={retryTranscription.isPending}
                  >
                    {tx("Try again")}
                  </Button>
                </div>
              )}

              {/* A script that came with the video and couldn't place itself yet */}
              {(file.metadata as any)?.pendingScript && file.status !== 'transcribing' && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900" role="status">
                  <p>{tx("{{name}} is waiting: it needs the video's start timecode.", { name: (file.metadata as any).pendingScript.name ?? tx("The script") })}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2 h-7"
                    onClick={() => {
                      const p = (file.metadata as any).pendingScript;
                      setTimecode(p.suggestedStartTimecode ?? p.startTimecode ?? '');
                      setAskTimecode({ fileId: file.id, message: p.error ?? tx("Type the timecode of the video's first frame.") });
                    }}
                  >
                    {tx("Finish script import")}
                  </Button>
                  {file.status === 'uploaded' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="mt-2 ml-2 h-7"
                      onClick={() => retryTranscription.mutate(file.id)}
                      disabled={retryTranscription.isPending}
                    >
                      {tx("Transcribe instead")}
                    </Button>
                  )}
                </div>
              )}

              {/* Captions timed for another frame rate were moved onto the speech (owner, Dec 7, 2026: fix, say so, offer Undo). */}
              {(file.metadata as any)?.driftFix && !(file.metadata as any).driftFix.kept && (
                <div className="rounded-md border border-sky-200 bg-sky-50 p-2 text-xs text-sky-900" role="status">
                  <p>
                    {tx("Caption times adjusted: the captions were timed for {{from}} fps and this video runs at {{to}} fps, so they drifted further off line by line. All lines were moved onto the speech; the words weren't changed.", { from: (file.metadata as any).driftFix.captionsFps, to: (file.metadata as any).driftFix.videoFps })}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" className="h-7" disabled={driftFixMutation.isPending}
                      onClick={() => driftFixMutation.mutate({ fileId: file.id, action: 'keep' })}>
                      {tx("Keep")}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7" disabled={driftFixMutation.isPending}
                      onClick={() => driftFixMutation.mutate({ fileId: file.id, action: 'undo' })}
                      aria-label={tx("Undo the timing fix for {{filename}}", { filename: file.filename })}>
                      {tx("Undo")}
                    </Button>
                  </div>
                </div>
              )}

              <ProjectAttachments fileId={file.id} attachments={file.metadata?.attachments} />

              {/* Actions */}
              {/* In workflow order (owner, Dec 6, 2026): Cast, then Auto, then the editor. */}
              {['transcribed', 'speakers_detected', 'speakers_validated', 'completed'].includes(file.status) && (
                <Button size="sm" variant="outline" className="w-full" onClick={() => setCastFor(file.id)} title={tx("Name the people shown in the video.")} aria-label={tx("Cast for {{filename}}", { filename: file.filename })}>
                  <Users className="w-4 h-4 mr-1" aria-hidden="true" />
                  {tx("Cast")}
                </Button>
              )}
              {['transcribed', 'speakers_detected', 'speakers_validated', 'completed'].includes(file.status) && (
                <LibraryAuto fileId={file.id} filename={file.filename} openCast={() => setCastFor(file.id)} openDialog={autoFor === file.id}
                  onBusy={(busy) => setBusy(file.id, busy)} />
              )}
              {preparing.has(file.id) ? (
                // Not a link while Auto prepares the editor: it opens by itself when ready.
                <Button size="sm" className="w-full" disabled data-testid="open-editor-waiting"
                  aria-label={tx("Open editor for {{filename}}: waiting while Auto prepares it", { filename: file.filename })}>
                  <Loader2 className="w-4 h-4 mr-1 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  {tx("Editor opens when ready")}
                </Button>
              ) : (
                <Link href={`/enhanced-script-editor/${file.id}`} className="block">
                  <Button size="sm" className="w-full" aria-label={tx("Open editor for {{filename}}", { filename: file.filename })}>
                    <Edit className="w-4 h-4 mr-1" aria-hidden="true" />
                    {tx("Open editor")}
                  </Button>
                </Link>
              )}
              {isDone(file) && (
                // Finished projects (roadmap: Described Classics, Phase 0): ready-to-post film and podcast.
                <Button size="sm" variant="outline" className="w-full border-green-300 text-green-800 hover:bg-green-50" onClick={() => setPackFor(file)}
                  aria-label={tx("Publish pack for {{filename}}", { filename: file.filename })} data-testid="library-publish-pack">
                  <PackageCheck className="w-4 h-4 mr-1" aria-hidden="true" />
                  {tx("Publish pack")}
                </Button>
              )}
              <div className="flex gap-2">
                {/* Green with a tick once the project has the person's own script; pressing it again replaces it. */}
                <Button
                  size="sm"
                  variant="outline"
                  className={`flex-1 ${file.hasCustomTranscript ? "border-green-300 bg-green-50 text-green-800 hover:bg-green-100 hover:text-green-900" : ""}`}
                  onClick={() => handleUploadScript(file.id)}
                  disabled={uploadScriptMutation.isPending && uploadingScript === file.id}
                  title={file.hasCustomTranscript ? tx("This project has your script. Upload another to replace it.") : tx("Add a transcript or captions with timing.")}
                  aria-label={file.hasCustomTranscript
                    ? tx("Script added for {{filename}}: upload another to replace it", { filename: file.filename })
                    : tx("Upload a timed script for {{filename}}", { filename: file.filename })}
                  data-testid="script-button"
                >
                  {uploadScriptMutation.isPending && uploadingScript === file.id ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-1" aria-hidden="true" />
                  ) : file.hasCustomTranscript ? (
                    <FileCheck className="w-4 h-4 mr-1" aria-hidden="true" />
                  ) : (
                    <Upload className="w-4 h-4 mr-1" aria-hidden="true" />
                  )}
                  {file.hasCustomTranscript ? tx("Script added") : tx("Script")}
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" variant="ghost" className="text-gray-500 hover:bg-red-50 hover:text-red-700" aria-label={tx("Delete {{filename}}", { filename: file.filename })} title={tx("Delete")}>
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{tx("Delete File")}</AlertDialogTitle>
                      <AlertDialogDescription>
                        {tx("Are you sure you want to delete \"")}{file.filename}{tx("\"? This action cannot be undone.")}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{tx("Cancel")}</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => deleteFileMutation.mutate(file.id)}
                        className="bg-red-600 hover:bg-red-700"
                      >
                        {tx("Delete")}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {files.length === 0 && (
        <div className="text-center py-12">
          <FileVideo className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">{tx("No videos yet")}</h3>
          <p className="text-gray-600">{tx("Add your first video to start an audio description.")}</p>
          <div className="mt-5 flex flex-col items-center gap-2">
            {demoButton("default")}
            <p className="text-xs text-gray-500">{tx("Or try a short film first: dialogue and cast are ready, nothing to upload.")}</p>
          </div>
        </div>
      )}

      {packFor && (
        <PublishPackDialog fileId={packFor.id} title={packFor.filename.replace(/\.[^.]+$/, "")} open onOpenChange={(o) => { if (!o) setPackFor(null); }} />
      )}
      <DemoPicker open={demoPickerOpen} onOpenChange={setDemoPickerOpen}
        have={files.map((f) => f.metadata?.demo?.demo).filter((d): d is string => !!d)} />

      {/* The script's timecodes need the video's start timecode */}
      {clockFor && (
        <ProjectClockDialog
          fileId={clockFor.id}
          filename={clockFor.filename}
          clock={clockFor}
          open={!!clockFor}
          onOpenChange={(o) => { if (!o) setClockFor(null); }}
        />
      )}
      <AlertDialog open={!!askTimecode} onOpenChange={(o) => { if (!o) setAskTimecode(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx("Where does the video start?")}</AlertDialogTitle>
            <AlertDialogDescription>{askTimecode?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={timecode}
            onChange={(e) => setTimecode(e.target.value)}
            placeholder="00;28;09;00"
            aria-label={tx("Timecode of the video's first frame")}
            autoFocus
          />
          <AlertDialogFooter>
            <AlertDialogCancel>{tx("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!timecode.trim()}
              onClick={() => {
                if (!askTimecode) return;
                setUploadingScript(askTimecode.fileId);
                uploadScriptMutation.mutate({ fileId: askTimecode.fileId, scriptFile: askTimecode.scriptFile, startTimecode: timecode.trim() });
              }}
            >
              {tx("Apply script")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Hidden file input for script upload */}
      <Input
        ref={fileInputRef}
        type="file"
        accept=".txt,.srt,.vtt"
        onChange={handleFileSelect}
        className="hidden"
      />

      {castFor !== null && <LibraryCast key={castFor} fileId={castFor} onDone={closeCast} />}
    </div>
  );
}