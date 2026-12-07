/**
 * Stem player: the program sound and the description voice-over as two lanes
 * under the video, each with mute, solo, volume and a waveform to click.
 *
 * The original sound is the video's own (its volume is set on the element: the
 * video comes from another site, so it cannot be routed through Web Audio).
 * The voice-over is one track the server builds (a background job) when Refresh is clicked; it
 * plays in an <audio> element kept in step with the video.
 *
 * In the Library (`library`, owner Dec 6, 2026) it opens as a mixer under a
 * finalized project's video: the same lanes, without Build or Refresh (Finalize
 * builds the track) and without its own Play choice (the card's sound buttons).
 */
import { useUnlockOnTap } from "@/lib/voice-player";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { activeJob, followJob, startJob, useAlive } from "@/lib/jobs";
import { friendlyError } from "@shared/friendly-error";
import type { JobView } from "@shared/jobs";
import { t as tx, formatLocale } from "@/i18n";
import { laneGains, duckAt, syncStep, type Lane, type LaneId } from "./stem-player-math";

const MAX_DRIFT_S = 0.08;
const STORE = "narratecue-stems";

interface Peaks { peaks: number[]; peaksPerSecond: number }
interface AdInfo extends Partial<Peaks> {
  built: boolean;
  builtAt?: string;
  durationMs?: number;
  cues?: { startMs: number; endMs: number }[];
}

function loadLanes(): Record<LaneId, Lane> {
  const base = { program: { muted: false, solo: false, volume: 1 }, ad: { muted: false, solo: false, volume: 1 } };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "{}");
    return { program: { ...base.program, volume: saved.program ?? 1 }, ad: { ...base.ad, volume: saved.ad ?? 1 } };
  } catch {
    return base;
  }
}

function Waveform({ peaks, perSecond, durationS, timeS, color, onSeek, label }: {
  peaks: number[]; perSecond: number; durationS: number; timeS: number; color: string; onSeek: (s: number) => void; label: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext("2d");
    if (!g) return;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    // Both lanes share the video's timeline, so their playheads line up.
    const total = durationS > 0 ? durationS : Math.max(peaks.length / perSecond, 0.001);
    const playedX = (timeS / total) * w;
    for (let x = 0; x < w; x++) {
      const from = Math.floor((x / w) * total * perSecond), to = Math.max(from + 1, Math.floor(((x + 1) / w) * total * perSecond));
      let p = 0;
      for (let i = from; i < to && i < peaks.length; i++) p = Math.max(p, peaks[i]);
      const bar = Math.max(1, (p / 100) * (h - 2));
      g.fillStyle = x <= playedX ? color : "rgba(148,163,184,0.55)";
      g.fillRect(x, (h - bar) / 2, 1, bar);
    }
    g.fillStyle = "#111827";
    g.fillRect(Math.min(w - 1, playedX), 0, 1.5, h);
  }, [peaks, perSecond, durationS, timeS, color]);
  return (
    <canvas
      ref={canvas}
      className="h-8 w-full flex-1 cursor-pointer rounded bg-gray-100 dark:bg-gray-800"
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(durationS)}
      aria-valuenow={Math.round(timeS)}
      tabIndex={0}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const total = durationS > 0 ? durationS : peaks.length / perSecond;
        onSeek(((e.clientX - r.left) / r.width) * total);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") onSeek(timeS + 5);
        if (e.key === "ArrowLeft") onSeek(Math.max(0, timeS - 5));
      }}
    />
  );
}

function Placeholder({ text }: { text: string }) {
  return (
    <span className="flex h-8 min-w-0 flex-1 items-center truncate rounded bg-gray-100 px-2 text-[11px] text-gray-500 dark:bg-gray-800" title={text}>
      {text}
    </span>
  );
}

export function StemPlayer({ videoRef, fileId, library = false }: { videoRef: RefObject<HTMLVideoElement>; fileId: number; library?: boolean }) {
  const queryClient = useQueryClient();
  const audio = useRef<HTMLAudioElement>(null);
  // iPhones: the voice-over may start later by itself only once a tap has unlocked it.
  useUnlockOnTap(audio);
  const [lanes, setLanes] = useState(loadLanes);
  const [duck, setDuck] = useState(() => localStorage.getItem(`${STORE}-duck`) !== "off");
  // Master: play the original only, or the original with the AD stem (like the final mix).
  const [withAdChoice, setWithAd] = useState(() => localStorage.getItem(`${STORE}-master`) !== "original");
  const withAd = library || withAdChoice;
  const [timeS, setTimeS] = useState(0);
  const [durationS, setDurationS] = useState(0);
  const lastSet = useRef<number | null>(null);
  const lastJump = useRef(0);

  const program = useQuery<Peaks>({ queryKey: [`/api/files/${fileId}/program-peaks`], staleTime: Infinity, retry: false });
  const ad = useQuery<AdInfo>({ queryKey: [`/api/script/${fileId}/ad-track/info`], staleTime: Infinity });
  // Building runs as a job on the server (it carries on if the page closes); this follows it.
  const alive = useAlive();
  const [building, setBuilding] = useState<{ done: number; total: number } | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const follow = useCallback(async (job: JobView) => {
    setBuildError(null);
    setBuilding({ done: job.progressDone, total: job.progressTotal });
    try {
      const end = await followJob(fileId, job, (j) => setBuilding({ done: j.progressDone, total: j.progressTotal }), alive);
      if (!end) return;
      if (end.status === "done") await queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}/ad-track/info`] });
      else if (end.status === "failed") setBuildError(end.error ?? "");
    } catch (e) {
      setBuildError(e instanceof Error ? e.message : "");
    } finally {
      if (alive()) setBuilding(null);
    }
  }, [fileId, alive, queryClient]);
  const refresh = {
    isPending: building !== null,
    mutate: () => {
      setBuilding({ done: 0, total: 0 });
      startJob(`/api/script/${fileId}/ad-track`).then(({ job }) => follow(job)).catch((e) => { setBuilding(null); setBuildError(e instanceof Error ? e.message : ""); });
    },
  };
  useEffect(() => {
    activeJob(fileId, "ad_track").then((j) => { if (j && alive()) follow(j); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId]);
  const adInfo = ad.data?.built ? ad.data : null;

  useEffect(() => {
    localStorage.setItem(STORE, JSON.stringify({ program: lanes.program.volume, ad: lanes.ad.volume }));
  }, [lanes.program.volume, lanes.ad.volume]);
  useEffect(() => { localStorage.setItem(`${STORE}-duck`, duck ? "on" : "off"); }, [duck]);
  useEffect(() => { localStorage.setItem(`${STORE}-master`, withAdChoice ? "ad" : "original"); }, [withAdChoice]);

  // Keep the voice-over in step with the video, and set both volumes.
  const apply = useCallback(() => {
    const v = videoRef.current, a = audio.current;
    if (!v) return;
    const gains = laneGains(lanes, withAd);
    const ms = v.currentTime * 1000;
    const programGain = gains.program * (duck && adInfo && gains.ad > 0 ? duckAt(ms, adInfo.cues ?? []) : 1);
    // Another part of the editor (line preview) may lower the video for a moment: leave it alone then.
    if (lastSet.current === null || Math.abs(v.volume - lastSet.current) < 0.01) {
      v.volume = Math.max(0, Math.min(1, programGain));
      lastSet.current = v.volume;
    }
    // A line preview plays its own take over the video: the AD track stays silent
    // meanwhile, or the same line would be heard twice (owner, Dec 6, 2026).
    if (a && v.dataset.preview === "1") {
      if (!a.paused) a.pause();
    } else if (a && adInfo) {
      a.volume = Math.max(0, Math.min(1, gains.ad));
      if (a.paused || v.paused) {
        a.playbackRate = v.playbackRate;
        if (Math.abs(a.currentTime - v.currentTime) > MAX_DRIFT_S && v.currentTime < a.duration) { a.currentTime = v.currentTime; lastJump.current = performance.now(); }
      } else {
        // Playing: small gaps closed by speed, only big ones by a jump (no cuts in the sound).
        const step = syncStep((v.currentTime - a.currentTime) * 1000, v.playbackRate, a.playbackRate, performance.now() - lastJump.current);
        if (step.jump && v.currentTime < a.duration) { a.currentTime = v.currentTime; lastJump.current = performance.now(); }
        if (Math.abs(a.playbackRate - step.rate) > 1e-6) a.playbackRate = step.rate;
      }
      if (!v.paused && a.paused && v.currentTime < (a.duration || 0)) a.play().catch(() => {});
      if (v.paused && !a.paused) a.pause();
    }
    setTimeS(v.currentTime);
    if (v.duration && isFinite(v.duration)) setDurationS(v.duration);
  }, [videoRef, lanes, duck, adInfo, withAd]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    let frame = 0;
    const loop = () => { apply(); frame = requestAnimationFrame(loop); };
    const start = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(loop); };
    const stop = () => { cancelAnimationFrame(frame); apply(); };
    // A seek or speed change while playing must not stop the loop: it only resyncs.
    const resync = () => apply();
    // A new speed: the AD player still holds sound made at the old speed (it ran
    // behind until a pause and play, owner's test Dec 7, 2026). A quick pause
    // empties it and apply() starts it again; no jump, so nothing is fetched again.
    const rate = () => {
      const a = audio.current;
      if (a && !a.paused) { a.pause(); a.playbackRate = v.playbackRate; }
      apply();
    };
    const handlers: [string, () => void][] = [["play", start], ["pause", stop], ["seeked", resync], ["ratechange", rate], ["loadedmetadata", resync]];
    handlers.forEach(([ev, h]) => v.addEventListener(ev, h));
    if (!v.paused) start(); else apply();
    return () => {
      cancelAnimationFrame(frame);
      handlers.forEach(([ev, h]) => v.removeEventListener(ev, h));
    };
  }, [videoRef, apply]);

  // Leave the video at full volume when the player goes away.
  useEffect(() => () => { if (videoRef.current) videoRef.current.volume = 1; }, [videoRef]);

  const seek = (s: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = Math.max(0, Math.min(s, v.duration || s));
  };
  const set = (id: LaneId, change: Partial<Lane>) => setLanes((l) => ({ ...l, [id]: { ...l[id], ...change } }));

  const row = (id: LaneId, name: string, wave: React.ReactNode) => {
    const lane = lanes[id];
    return (
      <div className="flex items-center gap-2">
        <span className="w-20 shrink-0 truncate text-xs font-medium text-gray-800 dark:text-gray-200">{name}</span>
        <Button
          size="sm" variant={lane.muted ? "default" : "outline"} className="h-6 w-6 p-0 text-[11px]"
          aria-pressed={lane.muted} title={tx("Mute")} aria-label={`${tx("Mute")}: ${name}`}
          onClick={() => set(id, { muted: !lane.muted })}
        >M</Button>
        <Button
          size="sm" variant={lane.solo ? "default" : "outline"} className="h-6 w-6 p-0 text-[11px]"
          aria-pressed={lane.solo} title={tx("Solo")} aria-label={`${tx("Solo")}: ${name}`}
          onClick={() => set(id, { solo: !lane.solo })}
        >S</Button>
        <input
          type="range" min={0} max={1} step={0.05} value={lane.volume}
          onChange={(e) => set(id, { volume: Number(e.target.value) })}
          className="w-14 shrink-0" aria-label={`${tx("Volume")}: ${name}`}
        />
        {wave}
      </div>
    );
  };

  return (
    <div className={`${library ? "mt-2" : "mt-3"} space-y-2 rounded-md border border-gray-200 p-2 dark:border-gray-700`} data-testid={library ? "library-mixer" : undefined}>
      {!library && <div className="flex items-center gap-2" role="radiogroup" aria-label={tx("Sound")}>
        <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{tx("Sound")}</span>
        <div className="inline-flex overflow-hidden rounded-md border border-gray-300 dark:border-gray-600">
          {([[false, tx("Original only")], [true, tx("With AD")]] as const).map(([value, label]) => (
            <button
              key={String(value)}
              type="button"
              role="radio"
              aria-checked={withAd === value}
              onClick={() => setWithAd(value)}
              className={`px-2.5 py-1 text-xs ${withAd === value ? "bg-blue-600 text-white" : "bg-white text-gray-700 hover:bg-gray-50 dark:bg-gray-900 dark:text-gray-300"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {withAd && !adInfo && <span className="text-[11px] text-gray-500">{tx("Build the AD track below to hear it.")}</span>}
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-gray-900 dark:text-white">{tx("Stems")}</span>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1 text-xs text-gray-700 dark:text-gray-300" title={tx("Lowers the original sound by about 8 dB while a description plays")}>
            <input type="checkbox" checked={duck} onChange={(e) => setDuck(e.target.checked)} />
            {tx("Duck original under AD")}
          </label>
          {!library && <Button size="sm" variant="outline" className="h-7 text-xs" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
            {refresh.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-1 h-3 w-3" />}
            {adInfo ? tx("Refresh") : tx("Build AD track")}
          </Button>}
        </div>
      </div>

      {row("program", tx("Original audio"),
        program.data
          ? <Waveform peaks={program.data.peaks} perSecond={program.data.peaksPerSecond} durationS={durationS} timeS={timeS} color="#2563eb" onSeek={seek} label={tx("Original audio waveform")} />
          : <Placeholder text={program.isError ? tx("No waveform: the video is no longer stored.") : tx("Reading the sound…")} />)}

      {row("ad", tx("AD voice-over"),
        adInfo?.peaks
          ? <Waveform peaks={adInfo.peaks} perSecond={adInfo.peaksPerSecond ?? 20} durationS={durationS} timeS={timeS} color="#f59e0b" onSeek={seek} label={tx("AD voice-over waveform")} />
          : <Placeholder text={refresh.isPending ? tx("Building the voice-over track…") : tx("Not built yet")} />)}

      {building && building.total > 0 && (
        <div role="status" aria-live="polite" className="text-[11px] text-gray-600 dark:text-gray-400">
          {tx("Voicing line {{done}} of {{total}}…", { done: building.done, total: building.total })}
          <Progress value={(building.done / building.total) * 100} className="mt-1 h-1.5" aria-label={tx("AD track progress")} />
        </div>
      )}
      {buildError !== null && (
        <p className="text-xs text-red-600" role="alert">
          {buildError.startsWith("No description line has words")
            ? tx("No description line has words yet. Write one, then click Build AD track.")
            : buildError && !buildError.startsWith("Something went wrong")
              ? `${tx("The voice-over track could not be built.")} ${friendlyError(buildError)}`
              : tx("The voice-over track could not be built. Try again.")}
        </p>
      )}
      {!library && !adInfo && !refresh.isPending && buildError === null && (
        <p className="text-[11px] text-gray-500">{tx("Click Build AD track to hear the descriptions with the video.")}</p>
      )}
      {!library && adInfo?.builtAt && (
        <p className="text-[11px] text-gray-500">
          {tx("Voice-over built {{when}}. Edits show after Refresh.", { when: new Date(adInfo.builtAt).toLocaleString(formatLocale()) })}
        </p>
      )}
      {adInfo && <audio ref={audio} src={`/api/script/${fileId}/ad-track.wav?v=${encodeURIComponent(adInfo.builtAt ?? "")}`} preload="auto" />}
    </div>
  );
}
