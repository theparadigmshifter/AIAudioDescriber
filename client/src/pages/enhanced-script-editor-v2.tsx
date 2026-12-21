import { StemPlayer } from "@/components/stem-player";
import { useAutoGate } from "@/components/auto-run";
import { AiReview, AiScoreChip, ApproveAll, linesToReview, ReviewNavigator, ScoreChip, shows, stepToReview, useApproveLevel, useViewFilter, ViewFilterSwitch } from "@/components/review-tools";
import { QualitySwitch } from "@/components/quality-switch";
import { Fragment, useState, useRef, useEffect, useCallback } from "react";
import { InsertLine } from "@/components/insert-line";
import { friendlyError } from "@shared/friendly-error";
import { useParams, Link, useLocation } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { TimingValidator } from "@/components/timing-validator";
import { ArrowLeft, Play, Pause, Save, Check, X, Wand2, Users, FileText, Download, Settings, Mic, Volume2, VideoOff, Lock, ChevronDown, ChevronUp, RotateCcw, RotateCw, Captions, BadgeCheck, Sparkles, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { AiDraftDialog } from "@/components/ai-draft-dialog";
import { TakesDialog, PronunciationsDialog } from "@/components/takes-and-pronunciations";
import { NewTakeMenu } from "@/components/new-take-menu";
import { LineStatusMenu, ApproveButton, TakeBadge, CommentsButton, CommentsDialog, useLineReview } from "@/components/line-review";
import { asLineStatus } from "@shared/line-review";
import { pronunciationsIn } from "@shared/pronunciation";
import { ToolbarScroller } from "@/components/toolbar-scroller";
import { aheadCount, takeCache, takesAhead } from "@/lib/take-cache";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import type { ImperativePanelHandle } from "react-resizable-panels";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { captionAt, SKIP_STEPS, type SubtitleMode } from "@/lib/editor-video";
import { NetflixCompliancePanel } from "@/components/netflix-compliance-panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { isShortGap, maxCharsForGap } from "@shared/timing";
import { ApprovalsBar, useReadiness } from "@/components/cast-and-approvals";
import { REVIEW } from "@shared/review";
import { PREVIEW_ROLL } from "@shared/constants";
import { cleanRoll, previewPlan, type Roll } from "@shared/preview";

const ROLL_KEY = "aiad.previewRoll";
/** Clicking a line: play it always, only the first click on that line, or never (the Play button always plays). */
const CLICK_PLAY_KEY = "aiad.clickToPlay";
type ClickPlay = "always" | "first" | "never";
const loadClickPlay = (): ClickPlay => {
  const v = localStorage.getItem(CLICK_PLAY_KEY);
  if (v === "always" || v === "never" || v === "first") return v;
  // On a touch screen a tap on a card is usually to scroll or select, not to play (owner, Dec 6, 2026).
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches ? "never" : "first";
};
function loadRoll(): Roll {
  try {
    const saved = JSON.parse(localStorage.getItem(ROLL_KEY) || "{}");
    return { preMs: cleanRoll(saved.preMs, PREVIEW_ROLL.PRE_MS), postMs: cleanRoll(saved.postMs, PREVIEW_ROLL.POST_MS) };
  } catch {
    return { preMs: PREVIEW_ROLL.PRE_MS, postMs: PREVIEW_ROLL.POST_MS };
  }
}
import { MediaExpiryNotice } from "@/components/media-expiry-notice";

/** Starting split between the script and the video, in percent of the window. */
const EDITOR_LAYOUT = { scriptPct: 72 } as const;
import type { MediaStatus } from "@shared/media-retention";

import { t as tx } from "@/i18n";
import { showTime, useClockView } from "@/lib/clock";
import { TimecodePanel } from "@/components/timecode-panel";
import { LineTiming } from "@/components/line-timing";
import { DescribedAudioDialog } from "@/components/described-audio-dialog";
import { DialogueStemDialog } from "@/components/dialogue-stem-dialog";
import { PublishPackDialog } from "@/components/publish-pack-dialog";
import { SubtitleExportDialog } from "@/components/subtitle-export-dialog";
import { FinalExportDialog } from "@/components/final-export-dialog";
import { FinalizeButton } from "@/components/finalize-button";
import { loadVoice, unlockMedia, unlockVoice, playVoice } from "@/lib/voice-player";
import { DownloadError, saveBlob } from "@/lib/download";
import type { TimedRow } from "@shared/retime";
import { activeJob, cancelJob, followJob, JobStartError, startJob, useAlive } from "@/lib/jobs";
import type { JobView } from "@shared/jobs";
import { draftSummary, type DraftAllResult } from "@/lib/draft-summary";
import { ProjectClockDialog, type ClockInfo } from "@/components/project-clock-dialog";
import { elapsedClock, exportClock, projectTimecode, type TimeBasis } from "@shared/timecode";
interface ScriptSegment {
  id: number | string;
  startTime: number;
  endTime: number;
  /** Exact times in ms, when the server sent them. */
  startMs?: number;
  endMs?: number;
  text: string;
  emotion: string;
  speaker?: string;
  thumbnail?: string;
  description: string;
  isEditing: boolean;
  type?: 'dialog' | 'ad' | 'ocr';
  duration?: number;
  voice?: string;
  /** Transcription confidence, whole percent; null if typed or unknown. */
  confidence?: number | null;
  /** Description lines: review status, the locked take, and open comments. */
  reviewStatus?: string;
  lockedTakeId?: number | null;
  openComments?: number;
  /** Description lines: how many voice-over takes, and the number of the one Play uses (null: none yet for these words). */
  takeCount?: number;
  currentTake?: number | null;
  /** The take Play reuses (its audio can come from the device); null when Play would voice new words. */
  playTakeId?: number | null;
  /** Description lines with words: rule score 0–100, and why it lost points. */
  score?: number | null;
  scoreReasons?: string[];
  /** The optional AI review (current words only). */
  aiScore?: number | null;
  aiReasons?: string[];
}

interface ScriptData {
  fileId: number;
  fileName: string;
  s3Url?: string | null;
  media?: MediaStatus;
  segments: ScriptSegment[];
  totalDuration: number;
}

/**
 * While Auto works on the project, the editor isn't shown (owner, Dec 6, 2026):
 * the person sees the progress and comes in once every line is voiced.
 */
export default function EnhancedScriptEditorV2() {
  const params = useParams();
  const gate = useAutoGate(parseInt(params.fileId || "0"));
  return gate.gated ? <>{gate.screen}</> : <EditorScreen />;
}

function EditorScreen() {
  const params = useParams();
  const fileId = parseInt(params.fileId || "0");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const videoRef = useRef<HTMLVideoElement>(null);

  const [editingSegments, setEditingSegments] = useState<Set<number>>(new Set());
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [skipSeconds, setSkipSeconds] = useState<number>(() => Number(localStorage.getItem("narratecue-skip")) || 3);
  const [subtitles, setSubtitles] = useState<SubtitleMode>(() => (localStorage.getItem("narratecue-subtitles") as SubtitleMode) || "off");
  useEffect(() => { localStorage.setItem("narratecue-skip", String(skipSeconds)); }, [skipSeconds]);
  useEffect(() => { localStorage.setItem("narratecue-subtitles", subtitles); }, [subtitles]);
  const skip = (seconds: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = Math.max(0, Math.min(v.duration || Infinity, v.currentTime + seconds));
  };
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [currentSegmentIndex, setCurrentSegmentIndex] = useState(0);
  const [segmentTexts, setSegmentTexts] = useState<Record<string, string>>({});
  const [autoScroll, setAutoScroll] = useState(true);
  const videoPanelRef = useRef<ImperativePanelHandle>(null);
  const [showAISuggestions, setShowAISuggestions] = useState(false);
  const [selectedSegmentForAI, setSelectedSegmentForAI] = useState<ScriptSegment | null>(null);
  // The Cast window (names, pictures, merging). Opened from the toolbar, the approvals bar, or the Library (?cast=1).
  const [castOpen, setCastOpen] = useState(() => new URLSearchParams(window.location.search).get("cast") === "1");
  // Auto runs from the Library (owner, Dec 6, 2026): the editor opens once every line is voiced.
  const [, navigate] = useLocation();
  const [viewFilter, setViewFilter] = useViewFilter();
  // Where the panels start (the header has two rows, and the review row wraps on a phone), so they fill the rest of the screen.
  const [headerHeight, setHeaderHeight] = useState(100);
  // Cuts and sound hits in the film (found once in the background; free): offered as places to start a line.
  const momentsQuery = useQuery<{ ready: boolean; building?: boolean; cutsMs?: number[]; hitsMs?: number[]; speechHitsMs?: number[] }>({
    queryKey: [`/api/script/${fileId}/moments`], enabled: !!fileId, staleTime: Infinity, retry: false,
    refetchInterval: (q) => (q.state.data?.building ? 5000 : false),
  });
  const filmMoments = momentsQuery.data?.ready
    ? { cutsMs: momentsQuery.data.cutsMs ?? [], hitsMs: momentsQuery.data.hitsMs ?? [], speechHitsMs: momentsQuery.data.speechHitsMs ?? [] }
    : momentsQuery.data?.building || momentsQuery.isLoading ? null : undefined;
  const headerObserver = useRef<ResizeObserver | null>(null);
  const headerRef = useCallback((el: HTMLDivElement | null) => {
    headerObserver.current?.disconnect();
    if (!el) return;
    // Where the panels start on the page: the header plus anything above it (the app may show a thin bar on top).
    const update = () => {
      const next = el.nextElementSibling;
      const top = next ? next.getBoundingClientRect().top + window.scrollY : el.getBoundingClientRect().bottom + window.scrollY;
      setHeaderHeight(Math.ceil(top));
    };
    update();
    headerObserver.current = new ResizeObserver(update);
    headerObserver.current.observe(el);
  }, []);
  const [approveLevel, setApproveLevel] = useApproveLevel();
  const [showNetflixCompliance, setShowNetflixCompliance] = useState(false);
  /** Short gaps the writer chose to open (they are folded by default). */
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set());
  /** Description lines whose timing fields are open. */
  const [timingOpen, setTimingOpen] = useState<Set<string>>(new Set());
  const [describedOpen, setDescribedOpen] = useState(false);
  const [stemOpen, setStemOpen] = useState(false);
  const [packOpen, setPackOpen] = useState(false);
  const [subtitlesOpen, setSubtitlesOpen] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);
  const [selectedSegmentForCompliance, setSelectedSegmentForCompliance] = useState<ScriptSegment | null>(null);
  const [drafting, setDrafting] = useState(false);
  /** Draft all (a job on the server): how far along it is. */
  const [draftProgress, setDraftProgress] = useState<{ done: number; total: number; failed: number } | null>(null);
  const [showExportPanel, setShowExportPanel] = useState(false);
  const scriptContainerRef = useRef<HTMLDivElement>(null);

  const { data: scriptData, isLoading, dataUpdatedAt: scriptUpdatedAt } = useQuery<ScriptData>({
    queryKey: [`/api/script/${fileId}`],
    enabled: fileId > 0,
  });

  // On opening, fetch the first lines' takes so the first Plays are instant (once per page).
  const warmed = useRef(false);
  useEffect(() => {
    if (warmed.current || !scriptData?.segments?.length) return;
    let stop = false;
    const t = setTimeout(() => { warmed.current = true; void takeCache.prefetch(fileId, takesAhead(scriptData.segments, null, aheadCount()), () => stop); }, 1500);
    return () => { stop = true; clearTimeout(t); };
  }, [scriptData, fileId]);

  const { data: readiness } = useReadiness(fileId);
  const { data: fileData } = useQuery<{ filename?: string } & ClockInfo>({
    queryKey: [`/api/files/${fileId}`],
    enabled: fileId > 0,
  });
  // The project's clock: timecode on the first frame and frame rate (display and export only).
  const projectClock = { startTimecode: fileData?.startTimecode ?? null, frameRate: fileData?.frameRate ?? null };
  const [clockView, setClockView] = useClockView();
  const [clockOpen, setClockOpen] = useState(false);
  // Where exported SRT, transcript and voice-over times count from. WebVTT and JSON always from zero.
  const [basisChoice, setBasisChoice] = useState<TimeBasis | null>(null);
  const basis: TimeBasis = basisChoice ?? (projectClock.frameRate && projectClock.startTimecode ? "project" : "zero");

  // Get video source with S3 URL fallback
  const mediaExpired = scriptData?.media?.state === "expired";
  const videoSrc = mediaExpired ? null : scriptData?.s3Url || `/uploads/${fileData?.filename}`;

  // Extract unique speakers
  const uniqueSpeakers = scriptData?.segments
    ? Array.from(new Set(scriptData.segments.map(s => s.speaker).filter(Boolean)))
    : [];

  // Video control functions
  const togglePlayPause = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
    }
  };

  const jumpToTime = (time: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = Math.max(0, Math.min(duration, time));
      setCurrentTime(time);
    }
  };

  // ---- Preview one line in place: a little before, the voice-over, a little after ----
  const [roll, setRoll] = useState<Roll>(loadRoll);
  const [clickPlay, setClickPlay] = useState<ClickPlay>(loadClickPlay);
  // Pre/post-roll on or off for Play (remembered). Off plays just the line, with its voice-over.
  const [rollOn, setRollOn] = useState(() => localStorage.getItem('aiad.rollOn') !== '0');
  const toggleRoll = () => setRollOn(v => { localStorage.setItem('aiad.rollOn', v ? '0' : '1'); return !v; });
  const playRoll: Roll = rollOn ? roll : { preMs: 0, postMs: 0 };
  const lastClickedId = useRef<number | string | null>(null);
  const changeClickPlay = (v: ClickPlay) => {
    setClickPlay(v);
    localStorage.setItem(CLICK_PLAY_KEY, v);
  };
  const updateRoll = (key: keyof Roll, seconds: string) => {
    setRoll(prev => {
      const next = { ...prev, [key]: cleanRoll(Number(seconds) * 1000, prev[key]) };
      localStorage.setItem(ROLL_KEY, JSON.stringify(next));
      return next;
    });
  };
  const [previewingId, setPreviewingId] = useState<string | number | null>(null);
  // Phone-width screens stack the video above the lines.
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 767px)").matches);
  useEffect(() => {
    const m = window.matchMedia?.("(max-width: 767px)");
    if (!m) return;
    const on = () => setNarrow(m.matches);
    m.addEventListener?.("change", on);
    return () => m.removeEventListener?.("change", on);
  }, []);
  // Phones (owner's iPhone test, Dec 6, 2026): the video sits at the top at full width, sized to fit
  // exactly (no drag bar), with Hide video / Show video to fold it to a slim bar. Remembered.
  const [videoFolded, setVideoFolded] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem("narratecue-phone-video") === "folded");
  useEffect(() => { localStorage.setItem("narratecue-phone-video", videoFolded ? "folded" : "open"); }, [videoFolded]);
  useEffect(() => {
    if (!narrow) return;
    const fit = () => {
      const group = window.innerHeight - headerHeight;
      if (group <= 0) return;
      const barPx = 40; // the Hide video bar
      const videoPx = videoFolded ? 0 : (window.innerWidth - 32) * 9 / 16 + 32;
      const pct = Math.min(60, Math.max(5, ((barPx + videoPx) / group) * 100));
      videoPanelRef.current?.resize(pct);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [narrow, videoFolded, headerHeight]);
  // The line whose voice-over is being made for Play (the first play of a line takes a few seconds).
  const [voicingId, setVoicingId] = useState<string | number | null>(null);
  const preview = useRef<{ stop: () => void } | null>(null);
  const stopPreview = () => {
    preview.current?.stop();
    preview.current = null;
  };
  useEffect(() => stopPreview, []);

  const previewSegment = async (segment: ScriptSegment) => {
    const video = videoRef.current;
    if (!video) return;
    stopPreview();
    // iPhones: start the voice player and the video inside this tap, so they may play once the voice has loaded.
    unlockVoice();
    const videoUnlocked = unlockMedia(video);
    const edited = (segmentTexts as Record<string, string | undefined>)[String(segment.id)];
    const words = (edited ?? segment.description ?? '').trim();
    let voice: HTMLAudioElement | null = null;
    let releaseVoice: (() => void) | null = null;
    let cancelled = false;
    let frame = 0;
    const originalVolume = video.volume;
    const stop = () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      releaseVoice?.();
      video.volume = originalVolume;
      video.pause();
      delete video.dataset.preview;
      setPreviewingId(null);
    };
    preview.current = { stop };
    video.dataset.preview = "1"; // the stem player keeps the AD track quiet while a line previews
    setPreviewingId(segment.id);

    // Jump the video while the voice-over loads: where Play starts doesn't depend on the voice.
    const videoMs = Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : undefined;
    const startPlan = previewPlan(Math.round(segment.startTime * 1000), Math.round(segment.endTime * 1000), null, playRoll, videoMs);
    try { video.currentTime = startPlan.fromMs / 1000; } catch { /* not loaded yet: set again below */ }

    try {
      if (segment.type !== 'dialog' && words) {
        let blob: Blob | null = null;
        const takeId = edited === undefined ? segment.playTakeId ?? null : null;
        if (takeId !== null) {
          // A take of these words exists: from the device if it was fetched before, else from its own address.
          if (!takeCache.has(takeId)) setVoicingId(segment.id);
          try {
            blob = await takeCache.get(fileId!, takeId);
          } catch {
            blob = null; // gone (e.g. replaced meanwhile): Listen below finds or makes the right one
          } finally {
            setVoicingId(null);
          }
        }
        if (!blob) {
          // The server keeps rendered voice-overs, so a line already heard comes back at once.
          setVoicingId(segment.id);
          let response: Response;
          try {
            response = await fetch(`/api/script/${fileId}/segments/${segment.id}/listen`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(edited !== undefined ? { text: edited } : {}),
            });
          } finally {
            setVoicingId(null);
          }
          if (!response.ok) {
            // A reply that isn't the app's own (a time-out at the web server) still says what happened.
            const body = await response.json().catch(() => ({} as { error?: string; ref?: string }));
            if (!body.error) throw new Error(response.status === 504 || response.status === 502 ? 'timed out (504)' : `Could not make the voice-over (${response.status})`);
            throw new Error(body.ref ? `${body.error} Reference: ${body.ref}` : body.error);
          }
          if (response.headers.get('X-Take-New') === 'true') queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] }); // the take badge
          blob = await response.blob();
          const madeId = Number(response.headers.get('X-Take-Id'));
          if (Number.isFinite(madeId) && madeId > 0) takeCache.put(madeId, blob);
        }
        if (cancelled) return;
        // The one voice player: another voice starting (a take, Listen) stops this preview.
        const loaded = await loadVoice(blob, () => { stop(); preview.current = null; });
        voice = loaded.audio;
        releaseVoice = loaded.release;
      }
      await videoUnlocked;
      if (cancelled) return;
      const voiceMs = voice && Number.isFinite(voice.duration) ? Math.round(voice.duration * 1000) : null;
      const plan = previewPlan(Math.round(segment.startTime * 1000), Math.round(segment.endTime * 1000), voiceMs, playRoll, videoMs);
      if (Math.abs(video.currentTime * 1000 - plan.fromMs) > 40) video.currentTime = plan.fromMs / 1000;
      await video.play();
      // Fetch the next lines' takes while this one plays (fewer on a phone, none in Data Saver).
      void takeCache.prefetch(fileId!, takesAhead(scriptData?.segments ?? [], segment.id, aheadCount()));
      let voiceStarted = false;
      const tick = () => {
        if (cancelled) return;
        const nowMs = video.currentTime * 1000;
        if (voice && !voiceStarted && plan.voiceAtMs !== null && nowMs >= plan.voiceAtMs) {
          voiceStarted = true;
          video.volume = Math.min(originalVolume, 0.35); // dialogue underneath, like the final mix
          voice.onended = () => { video.volume = originalVolume; };
          voice.play().catch(() => {});
        }
        if (nowMs >= plan.stopAtMs || video.paused || video.ended) {
          stop();
          preview.current = null;
          return;
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    } catch (error) {
      stop();
      preview.current = null;
      console.error(error);
      toast({ title: tx("Could not preview this line"), description: friendlyError(error), variant: 'destructive' });
    }
  };

  // Clicking a line's card previews it, unless the click was on a control or the text box.
  const onCardClick = (e: React.MouseEvent, segment: ScriptSegment) => {
    if ((e.target as HTMLElement).closest('button, a, input, textarea, select, [role="combobox"], [role="listbox"], [contenteditable="true"]')) return;
    if (window.getSelection()?.toString()) return; // selecting text, not clicking
    if (segment.isEditing) return;
    const again = lastClickedId.current === segment.id;
    lastClickedId.current = segment.id;
    if (clickPlay === 'never' || (clickPlay === 'first' && again)) return;
    previewSegment(segment);
  };

  const handleTimeUpdate = () => {
    if (videoRef.current && autoScroll) {
      const currentTime = videoRef.current.currentTime;
      setCurrentTime(currentTime);
      
      // Find current segment
      const currentSegment = scriptData?.segments.findIndex(segment => 
        currentTime >= segment.startTime && currentTime <= segment.endTime
      ) ?? -1;
      
      if (currentSegment !== -1 && currentSegment !== currentSegmentIndex) {
        setCurrentSegmentIndex(currentSegment);
        
        // Auto-scroll to current segment
        if (scriptContainerRef.current) {
          const segmentElement = scriptContainerRef.current.querySelector(`[data-segment-index="${currentSegment}"]`) as HTMLElement | null;
          if (segmentElement) {
            segmentElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      }
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (videoRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const newTime = (clickX / rect.width) * duration;
      jumpToTime(newTime);
    }
  };

  const handlePlaybackRateChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const rate = parseFloat(e.target.value);
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  // Segment editing functions
  /** A line just added with "+": open it for typing and bring it into view. */
  const openNewLine = (segmentId: number) => {
    setEditingSegments(prev => new Set(prev).add(segmentId));
    setSegmentTexts(prev => ({ ...prev, [segmentId]: '' }));
    requestAnimationFrame(() => document.querySelector(`[data-segment-id="${segmentId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };

  const startEditing = (segmentId: number | string) => {
    if (scriptData?.segments.find(s => s.id === segmentId)?.reviewStatus === 'locked') {
      toast({ title: tx("This line is locked"), description: tx("Open its status and choose \"Unlock to edit\" first. It goes back to Needs review.") });
      return;
    }
    setEditingSegments(prev => new Set(prev).add(Number(segmentId)));
    const segment = scriptData?.segments.find(s => s.id === segmentId);
    if (segment) {
      setSegmentTexts(prev => ({ 
        ...prev, 
        [segmentId]: segment.text || segment.description || '' 
      }));
    }
  };

  const handleCancel = (segmentId: number | string) => {
    setEditingSegments(prev => {
      const newSet = new Set(prev);
      newSet.delete(Number(segmentId));
      return newSet;
    });
    setSegmentTexts(prev => {
      const newTexts = { ...prev };
      delete newTexts[segmentId];
      return newTexts;
    });
  };

  const handleSave = async (segmentId: number | string, voice?: string, quiet = false): Promise<boolean> => {
    const newText = segmentTexts[segmentId];
    if (!newText?.trim()) return false;

    try {
      // Description slots keep their words in `description`; dialogue lines in `text`.
      const isAd = scriptData?.segments.find(s => s.id === segmentId)?.type === 'ad';
      const payload: any = isAd ? { description: newText.trim() } : { text: newText.trim() };
      if (voice) payload.voice = voice;

      await apiRequest('PUT', `/api/script/${fileId}/segments/${segmentId}`, payload);

      setEditingSegments(prev => {
        const newSet = new Set(prev);
        newSet.delete(Number(segmentId));
        return newSet;
      });
      
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
      queryClient.invalidateQueries({ queryKey: [`/api/files/${fileId}/readiness`] });
      
      if (!quiet) toast({
        title: tx("Segment Updated"),
        description: tx("The segment has been saved successfully."),
      });
      return true;
    } catch (error) {
      toast({
        title: tx("Save Failed"),
        description: friendlyError(error),
        variant: "destructive"
      });
      return false;
    }
  };

  /** "Save all": saves every line that is open for editing, one after another. */
  const [savingAll, setSavingAll] = useState(false);
  const saveAll = async () => {
    const open = Array.from(editingSegments);
    if (!open.length) return;
    setSavingAll(true);
    let saved = 0;
    for (const id of open) if (await handleSave(id, undefined, true)) saved++;
    setSavingAll(false);
    if (saved) toast({ title: saved === 1 ? tx("1 line saved") : tx("{{saved}} lines saved", { saved }) });
  };

  // AI Suggestions functionality
  const openAISuggestions = (segment: ScriptSegment) => {
    setSelectedSegmentForAI(segment);
    setShowAISuggestions(true);
  };

  const openNetflixCompliance = (segment: ScriptSegment) => {
    setSelectedSegmentForCompliance(segment);
    setShowNetflixCompliance(true);
  };

  // Children's content switch (per project)
  const setChildrensContent = async (on: boolean) => {
    try {
      await apiRequest('PUT', `/api/files/${fileId}/audience`, { audience: on ? 'children' : 'general' });
      queryClient.invalidateQueries({ queryKey: [`/api/files/${fileId}`] });
      toast({
        title: on ? tx("Children's content: on") : tx("Children's content: off"),
        description: on
          ? tx("Strong language in a description is now an error, and AI drafts use children's-content wording.")
          : tx("Strong language is now a note to check, not an error."),
      });
    } catch {
      toast({ title: tx("Could not change the setting"), variant: 'destructive' });
    }
  };

  // Which Claude model drafts this project: fast (Haiku) or best (Opus)
  const setBestQuality = async (on: boolean) => {
    try {
      const r = await apiRequest('PUT', `/api/files/${fileId}/ai-tier`, { aiTier: on ? 'best' : 'fast' });
      const data = await r.json();
      queryClient.invalidateQueries({ queryKey: [`/api/files/${fileId}`] });
      toast({
        title: on ? tx("Best quality: on (Opus)") : tx("Best quality: off (Haiku)"),
        description: on
          ? tx("AI drafts now use {{model}}: richer, about 30× the cost of Haiku.", { model: data.model })
          : tx("AI drafts now use {{model}}: fast and low-cost.", { model: data.model }),
      });
    } catch {
      toast({ title: tx("Could not change the setting"), variant: 'destructive' });
    }
  };

  // Lines that ran long when listened to (characters to cut), and AI
  // suggestions for shorter versions. A suggestion is never saved on its own:
  // "Use this" puts it in the edit box, and the writer saves it.
  const [overruns, setOverruns] = useState<Record<string, number>>({});
  const [shorter, setShorter] = useState<Record<string, { suggestion: string; suggestionChars: number; targetChars: number; fits: boolean }>>({});
  const [shorteningId, setShorteningId] = useState<string | number | null>(null);
  const suggestShorter = async (segment: ScriptSegment) => {
    setShorteningId(segment.id);
    try {
      const edited = (segmentTexts as Record<string, string | undefined>)[String(segment.id)];
      const r = await apiRequest('POST', `/api/script/${fileId}/segments/${segment.id}/shorten`, {
        ...(edited !== undefined ? { text: edited } : {}),
        charsToCut: overruns[String(segment.id)],
      });
      const data = await r.json();
      setShorter(prev => ({ ...prev, [String(segment.id)]: data }));
    } catch (error) {
      console.error(error);
      toast({ title: tx("Could not suggest a shorter version"), description: friendlyError(error), variant: 'destructive' });
    } finally {
      setShorteningId(null);
    }
  };
  const applyShorter = (segmentId: number | string) => {
    const s = shorter[String(segmentId)];
    if (!s) return;
    setEditingSegments(prev => new Set(prev).add(Number(segmentId)));
    setSegmentTexts(prev => ({ ...prev, [segmentId]: s.suggestion }));
    setShorter(prev => { const n = { ...prev }; delete n[String(segmentId)]; return n; });
    toast({ title: tx("Suggestion is in the edit box"), description: tx("Review it, then click Save to keep it.") });
  };

  // Voices offered by the server's voice engine (free Kokoro by default)
  const { data: voiceData } = useQuery<{ engine: string; defaultVoice: string; voices: { id: string; label: string }[] }>({
    queryKey: ['/api/voices'],
  });

  // Listen to a description line. Uses the unsaved edit if there is one.
  const [listeningId, setListeningId] = useState<string | number | null>(null);
  // The last take's settings per line, so "New take" can change one thing at a time.
  const [lastTake, setLastTake] = useState<Record<string, { baseSpeed: number; voice: string }>>({});
  const [takesFor, setTakesFor] = useState<number | string | null>(null);
  // "Fix a pronunciation…" opened from a line (that line's fixes are listed first).
  const [pronunciationsFor, setPronunciationsFor] = useState<ScriptSegment | null>(null);
  const [commentsFor, setCommentsFor] = useState<ScriptSegment | null>(null);
  const reviewAction = useLineReview(fileId);
  const { data: pronData } = useQuery<{ pronunciations: { id: number; word: string; sayAs: string }[] }>({ queryKey: ["/api/pronunciations"] });
  const lineText = (segment: ScriptSegment) =>
    (segmentTexts as Record<string, string | undefined>)[String(segment.id)] ?? segment.description ?? segment.text ?? '';
  const listenToSegment = async (segment: ScriptSegment, take: { baseSpeed?: number; voice?: string } = {}) => {
    stopPreview();
    unlockVoice(); // inside the tap, for iPhones; stops any other voice
    setListeningId(segment.id);
    try {
      const edited = (segmentTexts as Record<string, string | undefined>)[String(segment.id)];
      const response = await fetch(`/api/script/${fileId}/segments/${segment.id}/listen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(edited !== undefined ? { text: edited } : {}), ...take }),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'Could not render this line');
      }
      const h = (name: string) => response.headers.get(name) || '';
      await playVoice(await response.blob());

      setLastTake(prev => ({ ...prev, [String(segment.id)]: { baseSpeed: Number(h('X-Base-Speed') || 1), voice: h('X-Voice') } }));
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}/segments/${segment.id}/takes`] });
      if (h('X-Take-New') === 'true') queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] }); // the take badge
      const secs = (ms: string) => (Number(ms) / 1000).toFixed(1);
      const total = Number(h('X-Speed') || 1) * Number(h('X-Stretch') || 1);
      const faster = total > 1.005 ? ` (played ${Math.round((total - 1) * 100)}% faster, same pitch)` : '';
      const key = String(segment.id);
      if (h('X-Fits') === 'true') setOverruns(prev => { const n = { ...prev }; delete n[key]; return n; });
      else setOverruns(prev => ({ ...prev, [key]: Number(h('X-Chars-To-Cut')) }));
      const takeNote = h('X-Pronunciations-Used') === 'true' ? ' Your pronunciations were used.' : '';
      toast(h('X-Fits') === 'true'
        ? { title: 'Fits the gap' + (takeNote ? ' (pronunciations used)' : ''), description: `${secs(h('X-Duration-Ms'))} s of ${secs(h('X-Available-Ms'))} s available${faster}.` }
        : {
            title: tx("Too long for the gap"),
            description: `Over by ${secs(h('X-Over-By-Ms'))} s${faster}. Cut about ${h('X-Chars-To-Cut')} characters, or click "Shorter" for a suggestion.`,
            variant: 'destructive',
          });
    } catch (error) {
      toast({
        title: tx("Could not play this line"),
        description: friendlyError(error),
        variant: 'destructive',
      });
    } finally {
      setListeningId(null);
    }
  };

  // Voice change handler
  const handleVoiceChange = async (segmentId: number | string, voice: string) => {
    try {
      await apiRequest('PUT', `/api/script/${fileId}/segments/${segmentId}`, { voice });
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
      
      toast({
        title: tx("Voice Updated"),
        description: tx("Voice changed to {{voice}}", { voice }),
      });
    } catch (error) {
      toast({
        title: tx("Voice Update Failed"),
        description: tx("Failed to update segment voice."),
        variant: "destructive"
      });
    }
  };

  // Draft every empty description slot with AI (slots with text are left alone).
  // It runs on the server as a background job: it keeps going if this page is
  // closed, the bar shows how far along it is, and Stop ends it after the line in progress.
  const draftJob = useRef<number | null>(null);
  const alive = useAlive();
  const [stoppingDraft, setStoppingDraft] = useState(false);

  const followDraft = async (job: JobView) => {
    draftJob.current = job.id;
    setDrafting(true);
    setStoppingDraft(job.cancelRequested);
    let lastDone = -1;
    try {
      const end = await followJob(fileId, job, (j) => {
        setStoppingDraft(j.cancelRequested);
        const r = j.result as DraftAllResult | null;
        // While queued the server has not counted the lines yet: keep the count this page made.
        setDraftProgress((prev) => j.progressTotal > 0
          ? { done: j.progressDone, total: j.progressTotal, failed: r?.failed?.length ?? 0 }
          : prev ?? { done: 0, total: 0, failed: 0 });
        if (j.progressDone !== lastDone) {
          lastDone = j.progressDone;
          queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] }); // drafts appear as they arrive
        }
      }, alive);
      if (end) toast(draftSummary(end));
    } catch (error) {
      toast({ title: tx("Lost track of Draft all"), description: tx("It may still be running on the server. Reopen the project to see it."), variant: 'destructive' });
    } finally {
      if (alive()) {
        draftJob.current = null;
        setDrafting(false);
        setStoppingDraft(false);
        setDraftProgress(null);
        queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
      }
    }
  };

  // Opening the project while Draft all runs (another tab, or before a reload): show its progress.
  useEffect(() => {
    if (!(fileId > 0)) return;
    activeJob(fileId, "draft_all").then((j) => { if (j && alive() && draftJob.current === null) followDraft(j); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId]);

  const generateADSegments = async () => {
    const ids = (scriptData?.segments ?? [])
      // Short gaps are folded away and left for the writer; they hold a word or two at most.
      .filter((s) => s.type === 'ad' && !s.description?.trim() && !isShortGap(s.endTime - s.startTime))
      .map((s) => Number(s.id));
    if (!ids.length) {
      toast({ title: tx("Nothing to draft"), description: tx("Every description already has text (short gaps are left for you to write).") });
      return;
    }
    setDrafting(true);
    setDraftProgress({ done: 0, total: ids.length, failed: 0 });
    try {
      const { job } = await startJob(`/api/files/${fileId}/jobs/draft-all`, { segmentIds: ids });
      await followDraft(job);
    } catch (error) {
      const body = error instanceof JobStartError ? error.body : {};
      const blockers = Array.isArray(body.blockers) ? (body.blockers as string[]).join(' ') : '';
      toast({
        title: tx("AI drafting is locked"),
        description: blockers || friendlyError(error, 'Could not draft descriptions.'),
        variant: 'destructive',
      });
      setDrafting(false);
      setDraftProgress(null);
    }
  };

  const stopDraftAll = async () => {
    if (draftJob.current === null) return;
    setStoppingDraft(true);
    try { await cancelJob(fileId, draftJob.current); }
    catch (error) { setStoppingDraft(false); toast({ title: tx("Could not stop Draft all"), description: friendlyError(error), variant: 'destructive' }); }
  };

  // The AD track the stem player builds, saved as one full-length WAV (for an editing tool).
  const downloadAdTrack = async () => {
    try {
      const info = await (await fetch(`/api/script/${fileId}/ad-track/info`, { credentials: 'include' })).json();
      if (!info?.built) {
        toast({ title: tx("Build the AD track first"), description: tx("Under the video, click Build AD track (or Refresh), then download it here.") });
        return;
      }
      window.location.href = `/api/script/${fileId}/ad-track.wav?download=1`;
    } catch (error) {
      toast({ title: tx("Download failed"), description: friendlyError(error), variant: 'destructive' });
    }
  };

  // Export functionality
  // srt = audio descriptions only; srt-full = dialogue + descriptions; json = full script
  // A working export is named "<video> - DRAFT.<suffix>"; a final one (from Final export,
  // after the server's check) has the plain name. Throws with the server's reason.
  const saveTextExport = async (format: 'srt' | 'srt-full' | 'json' | 'vtt', final: boolean): Promise<string> => {
    const response = await fetch(`/api/script/${fileId}/export?format=${format}&basis=${basis}${final ? '&final=1' : ''}`, { credentials: 'include' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new DownloadError(String(data.error ?? `The server answered ${response.status}`), response.status, data);
    const blob = new Blob([format === 'json' ? JSON.stringify(data, null, 2) : data.content], {
      type: format === 'json' ? 'application/json' : format === 'vtt' ? 'text/vtt' : 'text/plain'
    });
    const baseName = scriptData?.fileName?.replace(/\.[^/.]+$/, '') || 'script';
    // One extension only: "<video> - AD.srt", "<video> - AD - DRAFT.srt".
    const [what, ext] = format === 'srt' ? ['AD', 'srt'] : format === 'srt-full' ? ['AD with dialogue', 'srt'] : format === 'vtt' ? ['AD descriptions', 'vtt'] : ['script', 'json'];
    const name = `${baseName} - ${what}${final ? '' : ' - DRAFT'}.${ext}`;
    saveBlob(blob, name);
    return name;
  };
  const exportScript = async (format: 'srt' | 'srt-full' | 'json' | 'vtt') => {
    try {
      const name = await saveTextExport(format, false);
      toast({
        title: tx("Export Complete"),
        description: tx("Downloaded {{download}}", { download: name }),
      });
    } catch (error) {
      toast({
        title: tx("Export Failed"),
        description: tx("Failed to export script."),
        variant: "destructive"
      });
    }
  };

  // After Approve: bring the next line still to review into view, and move the video there (owner, Dec 6, 2026).
  // The line to review the navigator is on (top bar: "To review 3 of 12").
  const [reviewCursor, setReviewCursor] = useState<number | string | null>(null);
  const stepReview = (dir: 1 | -1, from?: ScriptSegment) => {
    const pending = linesToReview(scriptData?.segments ?? []);
    const here = from ?? pending.find((p) => p.id === reviewCursor) ?? null;
    const fromTime = here ? here.startTime : dir === 1 ? -1 : Infinity;
    const step = stepToReview(pending, fromTime, here?.id ?? null, dir);
    if (!step) {
      toast({ title: tx("Every line with words is approved"), description: tx("Nothing left to review here.") });
      return;
    }
    if (step.wrapped && here) toast({ title: dir === 1 ? tx("Back to the first line to review") : tx("On to the last line to review") });
    setReviewCursor(step.line.id);
    if (viewFilter === 'dialog') setViewFilter('both'); // the line to review must be on screen
    goToLine(Number(step.line.id), Math.round(step.line.startTime * 1000));
  };
  // After Approve: on to the next line to review after this one.
  const goToNextToReview = (fromId: number | string) => {
    const from = scriptData?.segments.find((x) => x.id === fromId);
    stepReview(1, from);
  };

  // Final export's "Go to line": play from the line and bring it into view.
  const goToLine = (segmentId: number, startMs: number) => {
    jumpToTime(startMs / 1000);
    window.setTimeout(() => {
      const el = scriptContainerRef.current?.querySelector(`[data-segment-id="${segmentId}"]`) as HTMLElement | null;
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus({ preventScroll: true }); }
    }, 50);
  };

  // "Download project": both SRTs, a readable transcript and the script in one zip.
  // Built from the saved script, so lines still open for editing aren't included.
  const downloadProject = async () => {
    try {
      const response = await fetch(`/api/script/${fileId}/package?basis=${basis}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const match = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = match?.[1] || 'project.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      const open = editingSegments.size;
      toast({
        title: tx("Project downloaded"),
        description: open
          ? (open === 1 ? tx("Downloaded {{download}}. 1 line is still open for editing and not included until saved.", { download: a.download }) : tx("Downloaded {{download}}. {{open}} lines are still open for editing and not included until saved.", { download: a.download, open }))
          : tx("Downloaded {{download}}", { download: a.download }),
      });
    } catch (error) {
      toast({ title: tx("Download failed"), description: tx("Could not build the project zip."), variant: "destructive" });
    }
  };

  // "Voice-over for mixing": the description audio as one placed track, each
  // line, and a cue sheet, for a manual mix. Lines without a take are voiced for it.
  const [buildingVo, setBuildingVo] = useState(false);
  const downloadVoiceOver = async () => {
    setBuildingVo(true);
    toast({ title: tx("Building the voice-over…"), description: tx("Each line is rendered with its locked or newest take. This can take a minute.") });
    try {
      const response = await fetch(`/api/script/${fileId}/vo-package?basis=${basis}`);
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `HTTP ${response.status}`);
      const blob = await response.blob();
      const match = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = match?.[1] || 'voice-over.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: tx("Voice-over downloaded"), description: tx("Put the full-length WAV on its own track at {{tc}}, where the video starts. README.txt lists lines that aren't locked yet.", { tc: basis === "project" ? (projectTimecode(0, projectClock) ?? "00:00:00:00") : "00:00:00:00" }) });
    } catch (error) {
      toast({ title: tx("Download failed"), description: friendlyError(error), variant: "destructive" });
    } finally {
      setBuildingVo(false);
    }
  };

  // Utility functions
  // Project timecode when the frame rate is known (and chosen in Settings), else m:ss.
  const formatTime = (seconds: number): string => showTime(seconds * 1000, projectClock, clockView);
  // Rows in ms for the timing tools (the server sends exact ms; seconds are the fallback).
  const timedRow = (seg: ScriptSegment): TimedRow => ({
    id: Number(seg.id), type: seg.type ?? 'dialog',
    startMs: seg.startMs ?? Math.round(seg.startTime * 1000), endMs: seg.endMs ?? Math.round(seg.endTime * 1000),
    description: seg.description, reviewStatus: seg.reviewStatus,
  });
  const timedRows = (scriptData?.segments ?? []).map(timedRow);
  // The first exported line's time, so the export choice shows what it changes.
  const firstLineMs = (scriptData?.segments ?? []).filter((x) => x.type === 'ad' && x.description?.trim()).reduce((m, x) => Math.min(m, x.startTime * 1000), Infinity);
  const exportPreview = (b: TimeBasis) => {
    if (!Number.isFinite(firstLineMs)) return '';
    const ms = exportClock(projectClock, b)(firstLineMs);
    const t = Math.round(ms), two = (n: number) => String(n).padStart(2, '0');
    return `${two(Math.floor(t / 3_600_000))}:${two(Math.floor(t / 60_000) % 60)}:${two(Math.floor(t / 1000) % 60)},${String(t % 1000).padStart(3, '0')}`;
  };

  const getEmotionColor = (emotion: string): string => {
    const colors: Record<string, string> = {
      'happy': 'bg-yellow-100 text-yellow-800 border-yellow-200',
      'sad': 'bg-blue-100 text-blue-800 border-blue-200',
      'angry': 'bg-red-100 text-red-800 border-red-200',
      'neutral': 'bg-gray-100 text-gray-800 border-gray-200',
      'excited': 'bg-orange-100 text-orange-800 border-orange-200',
      'calm': 'bg-green-100 text-green-800 border-green-200',
      'intense': 'bg-purple-100 text-purple-800 border-purple-200',
      'menacing': 'bg-red-200 text-red-900 border-red-300',
      'powerful': 'bg-indigo-100 text-indigo-800 border-indigo-200',
    };
    return colors[emotion] || colors['neutral'];
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          </div>
          <p className="text-gray-600 font-medium">{tx("Loading Script Editor...")}</p>
        </div>
      </div>
    );
  }

  if (!scriptData) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-gray-900 mb-2">{tx("Script Not Found")}</h2>
          <p className="text-gray-500 mb-4">{tx("The requested script could not be loaded.")}</p>
          <Link href="/">
            <Button>
              <ArrowLeft className="w-4 h-4 mr-2" />
              {tx("Back to Library")}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <button type="button" onClick={() => stepReview(1)}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-gray-900 focus:ring-2 focus:ring-blue-600">
        {tx("Skip to review")}
      </button>
      {/* Clean Header */}
      <div ref={headerRef} className="sticky top-1.5 z-50 bg-white/95 dark:bg-gray-900/95 backdrop-blur-xl border-b border-gray-200 dark:border-gray-700 shadow-sm">
        <div className="max-w-full px-3 md:px-6">
          {/* On a phone the toolbar gets a full-width row of its own under the name (owner, Dec 6, 2026). */}
          <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-x-4 md:h-14">
            <div className="flex items-center gap-2 md:gap-4 min-w-0 shrink h-11 md:h-auto">
              <Link href="/">
                <Button variant="ghost" size="sm" className="hover:bg-gray-100 dark:hover:bg-gray-800 px-2 md:px-3" aria-label={tx("Library")}>
                  <ArrowLeft className="h-4 w-4 md:mr-2" aria-hidden="true" />
                  <span className="hidden md:inline">{tx("Library")}</span>
                </Button>
              </Link>
              <div className="h-6 w-px bg-gray-300 dark:bg-gray-600" />
              <h1 className="text-base md:text-lg font-semibold text-gray-900 dark:text-white truncate max-w-md min-w-0" title={scriptData.fileName}>
                {scriptData.fileName}
              </h1>
            </div>

            <ToolbarScroller className="basis-full md:basis-auto md:flex-1 border-t border-gray-100 md:border-t-0 dark:border-gray-800">
              <Button
                size="sm"
                onClick={() => navigate(`/?auto=${fileId}`)}
                disabled={drafting}
                title={tx("Draft every empty gap, voice every line and build the AD track, in one go.")}
                className="text-sm bg-purple-600 hover:bg-purple-700 text-white"
              >
                <Sparkles className="h-4 w-4 mr-1.5" aria-hidden="true" />
                {tx("Auto")}
              </Button>
              <QualitySwitch fileId={Number(fileId)} disabled={drafting} />

              <Button
                variant="outline"
                size="sm"
                onClick={generateADSegments}
                disabled={drafting || (!!readiness && !readiness.ready)}
                title={readiness && !readiness.ready ? readiness.blockers.join(' ') : tx("Draft every empty description with AI. Descriptions that already have text are left alone.")}
                className="text-sm bg-purple-50 border-purple-200 text-purple-700 hover:bg-purple-100"
              >
                <Wand2 className="h-4 w-4 mr-1.5" />
                {drafting && draftProgress ? tx("Drafting {{done}} of {{total}}…", { done: draftProgress.done, total: draftProgress.total }) : tx("Draft all descriptions")}
              </Button>
              
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCastOpen(true)}
                className="text-sm"
                title={tx("Name the speakers, pick their pictures, merge duplicates")}
              >
                <Users className="h-4 w-4 mr-1.5" />
                {tx("Cast")}
              </Button>
              
              {/* Export Button */}
              <div className="flex items-center">
                <Button
                  size="sm"
                  onClick={downloadProject}
                  className="text-sm mr-2"
                  title={tx("Both SRTs, a readable transcript and the script, in one zip")}
                >
                  <Download className="h-4 w-4 mr-1.5" />
                  {tx("Download project")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setFinalOpen(true)}
                  className="text-sm mr-2"
                  title={tx("Check the project and download the files for delivery")}
                >
                  <BadgeCheck className="h-4 w-4 mr-1.5" aria-hidden="true" />
                  {tx("Final export")}
                </Button>
                <FinalizeButton fileId={fileId} scriptVersion={scriptUpdatedAt} onNotReady={() => setFinalOpen(true)} />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="text-sm mr-2">
                      {tx("More exports")}
                      <ChevronDown className="h-3 w-3 ml-1" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-80">
                    <DropdownMenuLabel className="text-xs font-normal text-gray-500">{tx("Times in SRT, transcript and voice-over count from")}</DropdownMenuLabel>
                    <DropdownMenuRadioGroup value={basis} onValueChange={(v) => setBasisChoice(v as TimeBasis)}>
                      <DropdownMenuRadioItem value="project" disabled={!projectClock.frameRate} onSelect={(e) => e.preventDefault()}>
                        <div>
                          <div>{projectClock.frameRate ? tx("Project timecode ({{tc}})", { tc: projectTimecode(0, projectClock) ?? '' }) : tx("Project timecode (set the frame rate first)")}</div>
                          {projectClock.frameRate && exportPreview('project') && <div className="text-xs text-gray-500">{tx("First description at {{t}}", { t: exportPreview('project') })}</div>}
                        </div>
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="zero" onSelect={(e) => e.preventDefault()}>
                        <div>
                          <div>{tx("Zero (00:00:00:00)")}</div>
                          {exportPreview('zero') && <div className="text-xs text-gray-500">{tx("First description at {{t}}", { t: exportPreview('zero') })}</div>}
                        </div>
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-xs font-normal text-gray-500">{tx("Working exports (named DRAFT; for delivery use Final export)")}</DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => exportScript('srt')}>{tx("SRT (descriptions only)")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => exportScript('srt-full')}>{tx("SRT (with dialogue)")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setSubtitlesOpen(true)}>{tx("Subtitles to Netflix rules (SRT)…")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => exportScript('vtt')}>{tx("WebVTT descriptions (for web players, always from zero)")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => exportScript('json')}>{tx("JSON")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={downloadVoiceOver} disabled={buildingVo}>
                      {buildingVo ? tx("Building the voice-over…") : tx("Voice-over for mixing (zip)")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setDescribedOpen(true)}>{tx("Described audio for YouTube…")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={downloadAdTrack}>{tx("AD voice-over only (full-length WAV)")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setPackOpen(true)}>{tx("Publish pack (film + podcast)…")}</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setStemOpen(true)} data-testid="menu-split-dialogue">{tx("Split dialogue (dialogue and music tracks)…")}</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <DescribedAudioDialog fileId={fileId} open={describedOpen} onOpenChange={setDescribedOpen} />
                <DialogueStemDialog fileId={fileId} durationMs={duration ? Math.round(duration * 1000) : null} open={stemOpen} onOpenChange={setStemOpen} />
                <PublishPackDialog fileId={fileId} title={(scriptData?.fileName ?? "").replace(/\.[^.]+$/, "")} open={packOpen} onOpenChange={setPackOpen} />
                <SubtitleExportDialog fileId={fileId} fileName={scriptData?.fileName ?? ""} basis={basis} open={subtitlesOpen} onOpenChange={setSubtitlesOpen} />
                <FinalExportDialog
                  fileId={fileId}
                  open={finalOpen}
                  onOpenChange={setFinalOpen}
                  basis={basis}
                  openEdits={editingSegments.size}
                  formatMs={(ms) => formatTime(ms / 1000)}
                  onGoTo={goToLine}
                  exportText={saveTextExport}
                  onOpenDescribed={() => setDescribedOpen(true)}
                />
              </div>
              
              {/* Settings live in a menu so the toolbar fits narrow windows */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="text-sm">
                    <Settings className="h-4 w-4 mr-1.5" aria-hidden="true" />
                    {tx("Settings")}
                    <ChevronDown className="h-3 w-3 ml-1" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  <DropdownMenuCheckboxItem
                    checked={(fileData as { audience?: string } | undefined)?.audience === 'children'}
                    onCheckedChange={(v) => setChildrensContent(!!v)}
                    onSelect={(e) => e.preventDefault()}
                  >
                    <div>
                      <div>{tx("Children's content")}</div>
                      <div className="text-xs text-gray-500">{tx("Strong language becomes an error; AI drafts use children's wording.")}</div>
                    </div>
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={(fileData as { aiTier?: string } | undefined)?.aiTier === 'best'}
                    onCheckedChange={(v) => setBestQuality(!!v)}
                    onSelect={(e) => e.preventDefault()}
                  >
                    <div>
                      <div>{tx("Best quality (Opus)")}</div>
                      <div className="text-xs text-gray-500">{tx("Off: Haiku, fast and low-cost. On: Opus, richer drafts at about 30× the cost.")}</div>
                    </div>
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={autoScroll}
                    onCheckedChange={(v) => setAutoScroll(!!v)}
                    onSelect={(e) => e.preventDefault()}
                  >
                    <div>
                      <div>{tx("Auto-scroll")}</div>
                      <div className="text-xs text-gray-500">{tx("The script follows the line playing now.")}</div>
                    </div>
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={clockView === 'timecode' && !!projectClock.frameRate}
                    disabled={!projectClock.frameRate}
                    onCheckedChange={(v) => setClockView(v ? 'timecode' : 'elapsed')}
                    onSelect={(e) => e.preventDefault()}
                  >
                    <div>
                      <div>{tx("Show timecode")}</div>
                      <div className="text-xs text-gray-500">{projectClock.frameRate ? tx("Off: minutes and seconds from the start.") : tx("Set the frame rate to show timecode.")}</div>
                    </div>
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuItem onSelect={() => setClockOpen(true)}>{tx("Timecode and frame rate…")}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-xs font-normal text-gray-500">{tx("Skip back and forward by")}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={String(skipSeconds)} onValueChange={(v) => setSkipSeconds(Number(v))}>
                    {SKIP_STEPS.map((s) => (
                      <DropdownMenuRadioItem key={s} value={String(s)} onSelect={(e) => e.preventDefault()}>
                        {tx("{{s}} seconds", { s })}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              
              <Button
                size="sm"
                className="bg-blue-600 hover:bg-blue-700 text-white"
                onClick={saveAll}
                disabled={savingAll || editingSegments.size === 0}
                title={editingSegments.size ? tx("Save every line that is open for editing") : tx("Nothing to save: lines open for editing appear here")}
              >
                <Save className="h-4 w-4 mr-1.5" />
                {savingAll ? tx("Saving…") : editingSegments.size ? tx("Save all ({{count}})", { count: editingSegments.size }) : tx("Save all")}
              </Button>
            </ToolbarScroller>
          </div>
          {/* Review tools on their own row (owner, Dec 6, 2026: the top bar was full). One line; on a phone it swipes sideways, so the video keeps its room. */}
          <div role="toolbar" aria-label={tx("Review")} className="relative flex items-center gap-2 overflow-x-auto border-t border-gray-100 py-1.5 [scrollbar-width:thin] dark:border-gray-800">
            <span className="mr-1 shrink-0 text-xs font-semibold uppercase tracking-wide text-gray-500">{tx("Review")}</span>
            <ReviewNavigator pending={linesToReview(scriptData.segments)} cursorId={reviewCursor} onStep={(d) => stepReview(d)} />
            <ViewFilterSwitch value={viewFilter} onChange={setViewFilter} />
            <ApproveAll fileId={Number(fileId)} segments={scriptData.segments} level={approveLevel} setLevel={setApproveLevel} />
            <AiReview fileId={Number(fileId)} />
          </div>
        </div>
      </div>

      {/* Main Layout - Two Columns */}
      {/* Script on the left, video on the right; drag the bar between them to resize.
          The size is remembered in this browser; double-click the bar to reset it. */}
      {/* On a phone the video sits on top and the lines scroll below it (owner, Dec 6, 2026). */}
      <ResizablePanelGroup
        key={narrow ? "phone" : "wide"}
        direction={narrow ? "vertical" : "horizontal"}
        autoSaveId={narrow ? "narratecue-editor-layout-phone" : "narratecue-editor-layout"}
        className={narrow ? "!flex-col-reverse" : undefined}
        style={{ height: `calc(${narrow ? "100dvh" : "100vh"} - ${headerHeight}px)` }}
      >
        <ResizablePanel id="script" order={1} defaultSize={EDITOR_LAYOUT.scriptPct} minSize={40} className="flex flex-col overflow-hidden">
          {/* Script Content */}
          <div className="flex-1 overflow-hidden">
            <div 
              ref={scriptContainerRef}
              className="h-full overflow-y-auto px-3 pt-3 pb-24 sm:px-6 sm:py-6 space-y-3"
              style={{ 
                scrollbarWidth: 'none', 
                msOverflowStyle: 'none',
              }}
            >
              <ApprovalsBar fileId={fileId!} videoSrc={videoSrc} castOpen={castOpen} onCastOpenChange={setCastOpen} />
              {draftProgress && (
                <div className="sticky top-0 z-10 mb-3 rounded-md border border-purple-200 bg-purple-50 p-3 text-sm" role="status" aria-live="polite">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-purple-900">
                      {tx("Drafting descriptions:")} {draftProgress.done} {tx("of")} {draftProgress.total}
                      {draftProgress.failed > 0 && <span className="text-red-700"> · {draftProgress.failed} {tx("failed")}</span>}
                    </span>
                    <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={stopDraftAll} disabled={stoppingDraft}
                      title={tx("Finish the one in progress, then stop. Drafts made so far are kept.")}>
                      {stoppingDraft ? tx("Stopping…") : tx("Stop")}
                    </Button>
                  </div>
                  <Progress value={draftProgress.total ? (draftProgress.done / draftProgress.total) * 100 : 0} className="h-2" aria-label={tx("Drafting progress")} />
                  <p className="mt-1.5 text-xs text-purple-800">{tx("This runs on the server: you can close this page and come back.")}</p>
                </div>
              )}
              {/* "+" between lines (owner's go, Dec 8, 2026): a new description in the time between two lines. */}
              {shows(viewFilter, 'ad') && scriptData.segments.length > 0 && (
                <InsertLine fileId={fileId!} afterId={null} label={tx("Add a description before the first line")} onAdded={openNewLine} />
              )}
              {scriptData.segments.map((segment, index) => !shows(viewFilter, segment.type) ? null : (
                <Fragment key={segment.id}>{
                segment.type === 'ad'
                && isShortGap(segment.endTime - segment.startTime)
                && !(segment.description || segment.text)
                && !editingSegments.has(Number(segment.id))
                && !unfolded.has(String(segment.id)) ? (
                <div
                  key={segment.id}
                  data-segment-index={index}
                  data-segment-id={segment.id}
                  tabIndex={-1}
                  className="flex items-center justify-between rounded-md border border-dashed border-gray-300 dark:border-gray-700 px-4 py-1.5 text-xs text-gray-500"
                >
                  <span>
                    <span className="font-mono">{formatTime(segment.startTime)} → {formatTime(segment.endTime)}</span>
                    {' · '}{tx("Short gap (")}{(segment.endTime - segment.startTime).toFixed(1)} {tx("s): room for about")} {maxCharsForGap(segment.endTime - segment.startTime)} {tx("characters")}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs"
                    onClick={() => {
                      setUnfolded(prev => new Set(prev).add(String(segment.id)));
                      startEditing(segment.id);
                    }}
                  >
                    {tx("Write one anyway")}
                  </Button>
                </div>
                ) : (
                <div
                  key={segment.id}
                  data-segment-index={index}
                  data-segment-id={segment.id}
                  tabIndex={-1}
                  className={`group relative outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg transition-all duration-200 ${
                    currentSegmentIndex === index ? 'scale-[1.01]' : ''
                  }`}
                >
                  <Card onClick={(e) => onCardClick(e, segment)} className={`relative cursor-pointer border-l-4 transition-all duration-200 ${
                    segment.type === 'dialog' 
                      ? 'border-l-blue-500 bg-blue-50/30 dark:bg-blue-900/10' 
                      : segment.type === 'ad'
                      ? 'border-l-purple-500 bg-purple-50/30 dark:bg-purple-900/10'
                      : 'border-l-green-500 bg-green-50/30 dark:bg-green-900/10'
                  } ${
                    currentSegmentIndex === index 
                      ? 'shadow-lg ring-2 ring-blue-200 dark:ring-blue-800' 
                      : 'hover:shadow-md'
                  }`}>
                    <CardContent className="p-4">
                      {/* Segment Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {/* Speaker Name - Clean Design */}
                          <Badge 
                            variant={segment.type === 'dialog' ? 'default' : segment.type === 'ad' ? 'secondary' : 'outline'}
                            className="text-sm font-medium px-3 py-1"
                          >
                            {segment.type === 'dialog' 
                              ? segment.speaker || tx("Unknown Speaker")
                              : segment.type === 'ad' 
                              ? tx("Audio Description") 
                              : tx("Text on Screen")}
                          </Badge>
                          {segment.type === 'dialog' && typeof segment.confidence === 'number' && segment.confidence < REVIEW.LINE_CONFIDENCE_MIN * 100 && (
                            <Badge variant="outline" className="text-xs border-amber-400 text-amber-700" title={tx("The transcription wasn't sure about this line. Check it against the video and correct it if needed.")}>
                              {tx("Check this line (")}{segment.confidence}{tx("% sure)")}
                            </Badge>
                          )}
                          
                          {/* Timing: description lines can be moved (In, Out, Duration) */}
                          {segment.type === 'ad' ? (
                            <LineTiming
                              fileId={fileId}
                              row={timedRow(segment)}
                              rows={timedRows}
                              clock={projectClock}
                              view={clockView}
                              currentMs={Math.round(currentTime * 1000)}
                              open={timingOpen.has(String(segment.id))}
                              onOpenChange={(o) => setTimingOpen((prev) => { const n = new Set(prev); if (o) n.add(String(segment.id)); else n.delete(String(segment.id)); return n; })}
                              moments={filmMoments}
                              revision={scriptUpdatedAt}
                              seek={(ms) => { stopPreview(); videoRef.current?.pause(); jumpToTime(ms / 1000); }}
                            />
                          ) : (
                            <span className="text-xs text-gray-500 font-mono bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded">
                              {formatTime(segment.startTime)} → {formatTime(segment.endTime)}
                            </span>
                          )}
                          
                          {/* Emotion Tag */}
                          {segment.type === 'dialog' && segment.emotion && (
                            <Badge 
                              variant="outline" 
                              className={`text-xs ${getEmotionColor(segment.emotion)}`}
                            >
                              {segment.emotion}
                            </Badge>
                          )}
                        </div>
                        
                        {/* Actions: wrap to a second row in narrow windows instead of being cut off */}
                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => (previewingId === segment.id ? stopPreview() : previewSegment(segment))}
                            className="text-xs px-2 py-1 h-7"
                            title={(segment.type !== 'dialog' ? tx("Play this moment: {{before}} s before, the line with its voice-over, then {{after}} s after", { before: (playRoll.preMs / 1000).toFixed(1), after: (playRoll.postMs / 1000).toFixed(1) }) : tx("Play this moment: {{before}} s before, the line, then {{after}} s after", { before: (playRoll.preMs / 1000).toFixed(1), after: (playRoll.postMs / 1000).toFixed(1) }))}
                          >
                            {voicingId === segment.id
                              ? <span role="status" className="inline-flex items-center"><Loader2 className="h-3 w-3 mr-1 animate-spin" aria-hidden="true" />{
                                // A line with a take of its words only loads it; only new words are voiced.
                                segment.currentTake && (segmentTexts as Record<string, string | undefined>)[String(segment.id)] === undefined
                                  ? tx("Loading take {{n}}…", { n: segment.currentTake })
                                  : tx("Making the voice-over…")}</span>
                              : previewingId === segment.id ? <><Pause className="h-3 w-3 mr-1" />{tx("Stop")}</> : <><Play className="h-3 w-3 mr-1" />{tx("Play")}</>}
                          </Button>
                          {segment.type === 'ad' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => { e.stopPropagation(); toggleRoll(); }}
                              aria-pressed={rollOn}
                              className={`text-xs px-2 py-1 h-7 ${rollOn ? 'text-blue-700' : 'text-gray-500'}`}
                              title={rollOn
                                ? tx("Play includes {{v0}} s before and {{v1}} s after. Click to play just the line.", { v0: (roll.preMs / 1000).toFixed(1), v1: (roll.postMs / 1000).toFixed(1) })
                                : tx("Play is just the line. Click to add the moments before and after.")}
                            >
                              {tx("Pre/post-roll:")} {rollOn ? tx("on") : tx("off")}
                            </Button>
                          )}
                          
                          {segment.type === 'ad' && (
                            <>
                              <LineStatusMenu
                                fileId={fileId}
                                segmentId={segment.id}
                                status={asLineStatus(segment.reviewStatus)}
                                hasText={!!segment.description?.trim()}
                              />
                              <ApproveButton
                                fileId={fileId}
                                segmentId={segment.id}
                                status={asLineStatus(segment.reviewStatus)}
                                hasText={!!segment.description?.trim()}
                                onApproved={() => goToNextToReview(segment.id)}
                              />
                              <ScoreChip score={segment.score} reasons={segment.scoreReasons} level={approveLevel}
                                toReview={['draft', 'needs_review'].includes(asLineStatus(segment.reviewStatus))} />
                              <AiScoreChip score={segment.aiScore} reasons={segment.aiReasons} level={approveLevel}
                                toReview={['draft', 'needs_review'].includes(asLineStatus(segment.reviewStatus))} />
                              <TakeBadge
                                current={segment.currentTake ?? null}
                                count={segment.takeCount ?? 0}
                                hasText={!!segment.description?.trim()}
                                onOpen={() => setTakesFor(segment.id)}
                              />
                              <CommentsButton count={segment.openComments ?? 0} onClick={() => setCommentsFor(segment)} />
                              {segment.reviewStatus !== 'locked' && <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openAISuggestions(segment)}
                                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity text-xs px-2 py-1 h-7"
                              >
                                <Wand2 className="h-3 w-3 mr-1" />
                                {tx("AI")}
                              </Button>}
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => listenToSegment(segment)}
                                disabled={listeningId === segment.id || !((segmentTexts as Record<string, string | undefined>)[String(segment.id)] ?? segment.description ?? segment.text ?? '').trim()}
                                title={((segmentTexts as Record<string, string | undefined>)[String(segment.id)] ?? segment.description ?? segment.text ?? '').trim() ? tx("Hear this line in its voice, and check it fits the gap") : tx("Write a description first, then listen to it")}
                                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity text-xs px-2 py-1 h-7"
                              >
                                <Volume2 className="h-3 w-3 mr-1" />
                                {listeningId === segment.id ? tx("Rendering…") : tx("Listen")}
                              </Button>
                              <NewTakeMenu
                                disabled={listeningId !== null || !((segmentTexts as Record<string, string | undefined>)[String(segment.id)] ?? segment.description ?? segment.text ?? '').trim()}
                                last={lastTake[String(segment.id)]}
                                voices={voiceData?.voices ?? []}
                                onTake={(t) => listenToSegment(segment, t)}
                                onRewrite={() => openAISuggestions(segment)}
                                onPronunciation={() => setPronunciationsFor(segment)}
                                onTakes={() => setTakesFor(segment.id)}
                              />
                              {(() => {
                                const used = pronunciationsIn(lineText(segment), pronData?.pronunciations ?? []);
                                return used.length ? (
                                  <button
                                    type="button"
                                    onClick={() => setPronunciationsFor(segment)}
                                    className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100"
                                    title={tx("The voice says: {{v0}}. The written text and exports are unchanged.", { v0: used.map((p) => tx("\"{{word}}\" as \"{{sayAs}}\"", { word: p.word, sayAs: p.sayAs })).join(', ') })}
                                    aria-label={tx("Pronunciation fix in use on this line: {{v0}}", { v0: used.map((p) => p.word).join(', ') })}
                                  >
                                    <Volume2 className="h-3 w-3" aria-hidden="true" /> {tx("Pronunciation")}{used.length > 1 ? `s (${used.length})` : ''}
                                  </button>
                                ) : null;
                              })()}
                              {overruns[String(segment.id)] !== undefined && segment.reviewStatus !== 'locked' && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => suggestShorter(segment)}
                                  disabled={shorteningId === segment.id}
                                  className="text-xs px-2 py-1 h-7 text-amber-700"
                                  title={tx("Ask the AI for a shorter version. Nothing changes until you save it.")}
                                >
                                  <Wand2 className="h-3 w-3 mr-1" />
                                  {shorteningId === segment.id ? tx("Thinking…") : tx("Shorter")}
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openNetflixCompliance(segment)}
                                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity text-xs px-2 py-1 h-7 text-red-600"
                              >
                                {tx("Netflix")}
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                      
                      {/* Segment Content */}
                      {segment.type === 'dialog' ? (
                        /* Dialog - Read Only */
                        <div className="bg-white dark:bg-gray-800 rounded-lg p-4 border border-gray-200 dark:border-gray-700">
                          <div className="text-sm text-gray-900 dark:text-white leading-relaxed">
                            {segment.text}
                          </div>
                        </div>
                      ) : (
                        /* Editable Segments */
                        <div className="space-y-3">
                          {shorter[String(segment.id)] && (
                            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950 p-3 text-sm space-y-2">
                              <div className="font-medium">
                                {tx("Suggested shorter version (")}{shorter[String(segment.id)].suggestionChars} {tx("of")} {shorter[String(segment.id)].targetChars} {tx("characters")}
                                {shorter[String(segment.id)].fits ? ')' : tx(", still a little long)")}
                              </div>
                              <div className="italic">{shorter[String(segment.id)].suggestion}</div>
                              <div className="flex gap-2">
                                <Button size="sm" className="h-7 text-xs" onClick={() => applyShorter(segment.id)}>{tx("Use this")}</Button>
                                <Button size="sm" variant="outline" className="h-7 text-xs"
                                  onClick={() => setShorter(prev => { const n = { ...prev }; delete n[String(segment.id)]; return n; })}>
                                  {tx("Dismiss")}
                                </Button>
                              </div>
                            </div>
                          )}
                          {editingSegments.has(Number(segment.id)) ? (
                            <div className="space-y-3">
                              <textarea
                                value={segmentTexts[segment.id] || segment.text || segment.description || ''}
                                onChange={(e) => setSegmentTexts(prev => ({ ...prev, [segment.id]: e.target.value }))}
                                className="w-full p-3 border border-gray-300 dark:border-gray-600 rounded-lg resize-none focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-gray-800 dark:text-white text-sm"
                                rows={3}
                                autoFocus
                                onFocus={(e) => { const n = e.currentTarget.value.length; e.currentTarget.setSelectionRange(n, n); }}
                                onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); handleCancel(segment.id); } }}
                                aria-label={segment.type === 'ad' ? tx("Audio description") : tx("Text on screen")}
                                placeholder={(segment.type === 'ad' ? tx("Enter audio description...") : tx("Enter text content..."))}
                              />
                              
                              {/* Voice Picker for AD segments */}
                              {segment.type === 'ad' && (
                                <div className="flex items-center space-x-2">
                                  <Mic className="h-4 w-4 text-gray-500" />
                                  <Select 
                                    value={
                                      voiceData?.voices.some(v => v.id === segment.voice)
                                        ? segment.voice!
                                        : voiceData?.defaultVoice ?? ''
                                    }
                                    onValueChange={(voice) => handleVoiceChange(segment.id, voice)}
                                  >
                                    <SelectTrigger className="w-48 h-8 text-xs">
                                      <SelectValue placeholder={tx("Voice")} />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {(voiceData?.voices ?? []).map(v => (
                                        <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                              )}
                              
                              <div className="flex items-center justify-between">
                                <div className="text-xs text-gray-500">
                                  <TimingValidator 
                                    description={segmentTexts[segment.id] || segment.text || segment.description || ''}
                                    availableTime={segment.endTime - segment.startTime}
                                  />
                                </div>
                                <div className="flex items-center space-x-2">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleCancel(segment.id)}
                                    className="text-xs px-2 py-1 h-7"
                                  >
                                    <X className="h-3 w-3 mr-1" />
                                    {tx("Cancel")}
                                  </Button>
                                  <Button
                                    size="sm"
                                    onClick={() => handleSave(segment.id)}
                                    className="text-xs px-2 py-1 h-7 bg-blue-600 hover:bg-blue-700"
                                  >
                                    <Check className="h-3 w-3 mr-1" />
                                    {tx("Save")}
                                  </Button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div 
                                className="bg-white dark:bg-gray-800 rounded-lg p-4 border border-gray-200 dark:border-gray-700 cursor-text hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                role="button"
                                tabIndex={0}
                                aria-label={(segment.type === 'ad' ? tx("Edit audio description at {{time}}", { time: formatTime(segment.startTime) }) : tx("Edit text on screen at {{time}}", { time: formatTime(segment.startTime) }))}
                                onClick={(e) => { e.stopPropagation(); startEditing(segment.id); }}
                                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startEditing(segment.id); } }}
                              >
                                {segment.reviewStatus === 'locked' && (
                                  <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-gray-600">
                                    <Lock className="h-3 w-3" aria-hidden="true" /> {tx("Locked for the final render")}
                                  </div>
                                )}
                                <div className="text-sm text-gray-900 dark:text-white leading-relaxed">
                                  {segment.text || segment.description || (
                                    <span className="text-gray-400 italic">
                                      {tx("Click to add")} {segment.type === 'ad' ? tx("audio description") : tx("text content")}...
                                    </span>
                                  )}
                                </div>
                              </div>
                              
                              {/* Voice Display for AD segments */}
                              {segment.type === 'ad' && segment.voice && (
                                <div className="flex items-center space-x-2 px-2">
                                  <Mic className="h-3 w-3 text-gray-400" />
                                  <span className="text-xs text-gray-500">
                                    {tx("Voice:")} {segment.voice.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
                )
                }{shows(viewFilter, 'ad') && (
                  <InsertLine fileId={fileId!} afterId={Number(segment.id)} label={tx("Add a description after this line")} onAdded={openNewLine} />
                )}</Fragment>
              ))}
            </div>
          </div>
        </ResizablePanel>

        <ResizableHandle
          withHandle={!narrow}
          disabled={narrow}
          className={`${narrow ? "h-px" : "w-1.5"} bg-gray-200 hover:bg-blue-300 focus-visible:bg-blue-400 dark:bg-gray-700 transition-colors`}
          aria-label={tx("Resize the video panel. Use the arrow keys, or double-click to reset.")}
          title={tx("Drag to resize the video. Double-click to reset.")}
          onDoubleClick={() => videoPanelRef.current?.resize(100 - EDITOR_LAYOUT.scriptPct)}
        />

        <ResizablePanel id="video" order={2} ref={videoPanelRef} defaultSize={100 - EDITOR_LAYOUT.scriptPct} minSize={narrow ? 5 : 18} maxSize={60} className="bg-white dark:bg-gray-900 flex flex-col overflow-y-auto">
          {narrow && (
            <div className="flex h-10 shrink-0 items-center justify-end border-b border-gray-200 px-3 dark:border-gray-700">
              <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" aria-expanded={!videoFolded} data-testid="video-fold"
                onClick={() => setVideoFolded((f) => !f)}>
                {videoFolded ? <ChevronDown className="mr-1 h-4 w-4" aria-hidden="true" /> : <ChevronUp className="mr-1 h-4 w-4" aria-hidden="true" />}
                {videoFolded ? tx("Show video") : tx("Hide video")}
              </Button>
            </div>
          )}
          {/* Video Player - Fixed Position (folded on a phone: still plays, just out of sight) */}
          <div className={`flex-shrink-0 ${narrow ? "px-4 pb-4 pt-2" : "p-4"} ${narrow && videoFolded ? "h-0 overflow-hidden !p-0" : ""}`}>
            <Card className="overflow-hidden shadow-lg">
              <div className="relative aspect-video bg-black rounded-lg overflow-hidden">
                {videoSrc ? (
                  <video
                    ref={videoRef}
                    src={videoSrc}
                    className="w-full h-full object-contain"
                    onTimeUpdate={handleTimeUpdate}
                    onLoadedData={() => {
                      if (videoRef.current) {
                        setDuration(videoRef.current.duration);
                      }
                    }}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    controls={false}
                    // Phones play in the page, under the lines, never full screen (owner, Dec 6, 2026).
                    playsInline
                    {...{ 'webkit-playsinline': 'true' }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-white p-3">
                    <div className="text-center text-xs">
                      {mediaExpired ? <VideoOff className="w-6 h-6 mx-auto mb-2" aria-hidden="true" /> : <Play className="w-6 h-6 mx-auto mb-2" aria-hidden="true" />}
                      <p>{mediaExpired ? tx("This video was removed after its storage period. Your transcript and descriptions are still here.") : tx("Video not available")}</p>
                    </div>
                  </div>
                )}
                
                {videoSrc && (() => {
                  const cue = captionAt(scriptData?.segments ?? [], currentTime, subtitles, segmentTexts as Record<string, string | undefined>);
                  return cue ? (
                    <div className="pointer-events-none absolute inset-x-0 bottom-24 flex justify-center px-4" aria-live="off">
                      <span className={`max-w-[90%] rounded bg-black/75 px-2 py-1 text-center text-sm leading-snug ${cue.kind === "ad" ? "italic text-yellow-300" : "text-white"}`}>
                        {cue.text}
                      </span>
                    </div>
                  ) : null;
                })()}

                {/* Compact Video Controls */}
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 to-transparent p-3">
                  <div className="space-y-2">
                    {/* Progress Bar */}
                    <div 
                      className="w-full bg-white/20 rounded-full h-1.5 cursor-pointer"
                      onClick={handleSeek}
                    >
                      <div 
                        className="bg-blue-500 h-1.5 rounded-full transition-all duration-100"
                        style={{ width: `${(currentTime / duration) * 100}%` }}
                      />
                    </div>
                    
                    {/* Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <div className="flex items-center space-x-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => skip(-skipSeconds)}
                          className="text-white hover:bg-white/20 h-7 w-7 p-0"
                          title={tx("Back {{s}} s", { s: skipSeconds })}
                          aria-label={tx("Back {{s}} s", { s: skipSeconds })}
                        >
                          <RotateCcw className="h-3 w-3" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={togglePlayPause}
                          className="text-white hover:bg-white/20 h-7 w-7 p-0"
                        >
                          {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => skip(skipSeconds)}
                          className="text-white hover:bg-white/20 h-7 w-7 p-0"
                          title={tx("Forward {{s}} s", { s: skipSeconds })}
                          aria-label={tx("Forward {{s}} s", { s: skipSeconds })}
                        >
                          <RotateCw className="h-3 w-3" />
                        </Button>
                        
                        <span className="text-white text-xs font-mono whitespace-nowrap">
                          {formatTime(currentTime)} / {formatTime(duration)}
                        </span>
                      </div>
                      
                      <div className="flex items-center gap-1.5">
                      <label className="flex items-center gap-1 text-white" title={tx("Subtitles")}>
                        <Captions className="h-3.5 w-3.5" aria-hidden="true" />
                        <select
                          value={subtitles}
                          onChange={(e) => setSubtitles(e.target.value as SubtitleMode)}
                          className="bg-white/20 text-white text-xs rounded px-1.5 py-0.5 border-none outline-none"
                          aria-label={tx("Subtitles")}
                        >
                          <option value="off" className="text-black">{tx("Off")}</option>
                          <option value="dialogue" className="text-black">{tx("Dialogue")}</option>
                          <option value="all" className="text-black">{tx("Dialogue + AD")}</option>
                          <option value="ad" className="text-black">{tx("AD only")}</option>
                        </select>
                      </label>
                      <select
                        value={playbackRate}
                        onChange={handlePlaybackRateChange}
                        className="bg-white/20 text-white text-xs rounded px-1.5 py-0.5 border-none outline-none"
                      >
                        <option value={0.75} className="text-black">0.75x</option>
                        <option value={1} className="text-black">1x</option>
                        <option value={1.25} className="text-black">1.25x</option>
                        <option value={1.5} className="text-black">1.5x</option>
                      </select>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
            {scriptData?.media?.state === "expiring" && (
              <div className="mt-3"><MediaExpiryNotice media={scriptData.media} /></div>
            )}
            <TimecodePanel
              videoRef={videoRef}
              currentMs={currentTime * 1000}
              durationMs={duration * 1000}
              clock={projectClock}
              view={clockView}
              onSetClock={() => setClockOpen(true)}
            />
            <ProjectClockDialog fileId={fileId} filename={fileData?.filename} clock={fileData ?? {}} open={clockOpen} onOpenChange={setClockOpen} />
            <StemPlayer videoRef={videoRef} fileId={fileId} />
          </div>
          
          {/* Video Info Panel */}
          <div className="p-4 border-t border-gray-200 dark:border-gray-700">
            <div className="space-y-3">
              <div className="text-sm">
                <div className="font-medium text-gray-900 dark:text-white mb-2">{tx("Playback Info")}</div>
                <div className="space-y-1 text-xs text-gray-600 dark:text-gray-400">
                  <div>{tx("Duration:")} {elapsedClock(duration * 1000)}</div>
                  <div>{tx("Current:")} {formatTime(currentTime)}</div>
                  <div>{tx("Segment:")} {currentSegmentIndex + 1} {tx("of")} {scriptData.segments.length}</div>
                  <div>{tx("Auto-scroll:")} {autoScroll ? tx("Active") : tx("Disabled")}</div>
                </div>
              </div>

              <div className="text-sm">
                <div className="font-medium text-gray-900 dark:text-white mb-1">{tx("Line preview")}</div>
                <p className="text-xs text-gray-600 dark:text-gray-400 mb-2">{tx("Play a line in place, with a little before and after.")}</p>
                <label className="flex items-center gap-1 text-xs text-gray-700 dark:text-gray-300 mb-2">
                  {tx("Clicking a line plays it:")}
                  <select
                    value={clickPlay}
                    onChange={(e) => changeClickPlay(e.target.value as ClickPlay)}
                    className="rounded border border-gray-300 px-1 py-0.5"
                    aria-label={tx("When clicking a line plays it")}
                  >
                    <option value="first">{tx("First click only")}</option>
                    <option value="always">{tx("Every click")}</option>
                    <option value="never">{tx("Never (use Play)")}</option>
                  </select>
                </label>
                <div className="flex items-center gap-3 text-xs text-gray-700 dark:text-gray-300">
                  <label className="flex items-center gap-1">
                    <input
                      type="number" min={0} max={PREVIEW_ROLL.MAX_MS / 1000} step={0.5}
                      value={roll.preMs / 1000}
                      onChange={(e) => updateRoll('preMs', e.target.value)}
                      className="w-14 rounded border border-gray-300 px-1 py-0.5"
                      aria-label={tx("Seconds before the line")}
                    />
                    {tx("s before")}
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="number" min={0} max={PREVIEW_ROLL.MAX_MS / 1000} step={0.5}
                      value={roll.postMs / 1000}
                      onChange={(e) => updateRoll('postMs', e.target.value)}
                      className="w-14 rounded border border-gray-300 px-1 py-0.5"
                      aria-label={tx("Seconds after the line")}
                    />
                    {tx("s after")}
                  </label>
                </div>
              </div>
              
              {uniqueSpeakers.length > 0 && (
                <div className="text-sm">
                  <div className="font-medium text-gray-900 dark:text-white mb-2">{tx("Speakers")}</div>
                  <div className="space-y-1">
                    {uniqueSpeakers.slice(0, 3).map(speaker => (
                      <Badge key={speaker} variant="outline" className="text-xs mr-1 mb-1">
                        {speaker}
                      </Badge>
                    ))}
                    {uniqueSpeakers.length > 3 && (
                      <Badge variant="outline" className="text-xs">
                        +{uniqueSpeakers.length - 3} {tx("more")}
                      </Badge>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>

      <CommentsDialog
        fileId={fileId}
        segmentId={commentsFor?.id ?? null}
        line={commentsFor ? lineText(commentsFor) : undefined}
        onClose={() => setCommentsFor(null)}
      />
      <TakesDialog fileId={fileId!} segmentId={takesFor}
        lockedTakeId={scriptData?.segments.find(s => s.id === takesFor)?.lockedTakeId ?? null}
        locked={scriptData?.segments.find(s => s.id === takesFor)?.reviewStatus === 'locked'}
        onLock={(takeId) => takesFor !== null && reviewAction(takesFor, 'lock', { takeId }, 'Locked with this take')} onClose={() => setTakesFor(null)}
        voiceLabel={(id) => voiceData?.voices.find(v => v.id === id)?.label ?? id} />
      <PronunciationsDialog
        open={!!pronunciationsFor}
        line={pronunciationsFor ? lineText(pronunciationsFor) : undefined}
        onClose={() => setPronunciationsFor(null)}
        onSaveAndListen={() => {
          const seg = pronunciationsFor;
          setPronunciationsFor(null);
          if (seg) listenToSegment(seg, lastTake[String(seg.id)] ?? {}); // same voice and speed, new pronunciations
        }}
      />

      {/* AI on one description: a fresh draft, saved only on "Use this" */}
      <AiDraftDialog
        fileId={fileId!}
        segment={showAISuggestions && selectedSegmentForAI ? {
          id: selectedSegmentForAI.id,
          startMs: Math.round(selectedSegmentForAI.startTime * 1000),
          endMs: Math.round(selectedSegmentForAI.endTime * 1000),
          description: selectedSegmentForAI.description ?? '',
        } : null}
        onClose={() => setShowAISuggestions(false)}
        onUsed={(id) => handleCancel(id)}
      />

      {/* Netflix Compliance Panel (Esc or clicking outside closes it) */}
      <Dialog open={showNetflixCompliance && !!selectedSegmentForCompliance} onOpenChange={setShowNetflixCompliance}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tx("Netflix style check")}</DialogTitle>
            <DialogDescription>{tx("Checks this description against the Netflix Audio Description Style Guide.")}</DialogDescription>
          </DialogHeader>
          {selectedSegmentForCompliance && (
            <NetflixCompliancePanel
              description={selectedSegmentForCompliance.text || selectedSegmentForCompliance.description || ''}
              duration={selectedSegmentForCompliance.endTime - selectedSegmentForCompliance.startTime}
              fileId={Number(fileId)}
              segmentId={selectedSegmentForCompliance.id}
              onValidationComplete={() => {}}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}