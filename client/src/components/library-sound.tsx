/**
 * Library sound choice (owner, Dec 6, 2026): watch a project with its original
 * sound, with the audio description (+AD), or the description alone (AD only).
 * Shown under every video; +AD and AD only open once the project is finalized
 * (editor: Finalize) and its AD track is built from the locked takes. Until
 * then they are greyed, with what's missing and how to make it ready. "Mixer"
 * opens the editor's stem player (lanes with mute, solo and volume) instead.
 * The AD voice-over plays in an
 * <audio> element kept in step with the card's video, like the editor's stem
 * player; the original dips under each line with +AD, and is muted for AD only.
 *
 * Phones: iPhones ignore volume on a video (mute still works), so +AD plays the
 * original at full volume there. The voice-over is unlocked inside the tap on a
 * choice, so iOS lets it start when the video plays.
 */
import { useUnlockOnTap } from "@/lib/voice-player";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { Captions, Info, Loader2, SlidersHorizontal } from "lucide-react";
import type { CaptionMode } from "@shared/captions";
import { t as tx } from "@/i18n";
import { soundGains, syncStep, type SoundMode } from "./stem-player-math";
import { StemPlayer } from "./stem-player";

const STORE = "narratecue-library-sound";
/** The subtitles each sound shows (owner, Dec 7, 2026). */
const SUBTITLES_OF: Record<SoundMode, CaptionMode> = { original: "dialogue", with_ad: "all", ad_only: "ad" };
type SubsOn = Partial<Record<SoundMode, boolean>>;

interface AdInfo {
  built: boolean; builtAt?: string; cues?: { startMs: number; endMs: number }[];
  finalized?: boolean; ready?: boolean; building?: boolean; buildFailed?: boolean;
}

export function LibrarySound({ fileId, videoRef, onCaptions }: { fileId: number; videoRef: RefObject<HTMLVideoElement>; onCaptions?: (m: CaptionMode) => void }) {
  const info = useQuery<AdInfo>({
    queryKey: [`/api/script/${fileId}/ad-track/info`], staleTime: 60_000, retry: false,
    // While the track builds after Finalize, look again every few seconds.
    refetchInterval: (q) => (q.state.data?.building ? 5000 : false),
  });
  const [mode, setMode] = useState<SoundMode>(() => (localStorage.getItem(`${STORE}-${fileId}`) as SoundMode) || "original");
  const [mixer, setMixer] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  // Timing readout for testing on a real device: add ?sync=1 to the address.
  const showSync = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("sync") === "1";
  const corrections = useRef(0);
  const lastJump = useRef(0);
  const nudges = useRef(0);
  // iPhones: the voice-over may start later by itself only once a tap has unlocked it.
  useUnlockOnTap(audio);
  // +AD and AD only: finalized, and the track built from the script as it is now.
  const ad = info.data?.built && info.data.ready ? info.data : null;
  const synced = ad && !mixer; // the mixer plays the voice-over itself

  const [subs, setSubs] = useState<SubsOn>(() => {
    try { return JSON.parse(localStorage.getItem(`${STORE}-subs-${fileId}`) ?? "{}"); } catch { return {}; }
  });
  useEffect(() => { localStorage.setItem(`${STORE}-${fileId}`, mode); }, [fileId, mode]);
  useEffect(() => { localStorage.setItem(`${STORE}-subs-${fileId}`, JSON.stringify(subs)); }, [fileId, subs]);

  useEffect(() => {
    const v = videoRef.current, a = audio.current;
    if (!v || mixer) return;
    const cues = ad?.cues ?? [];
    let raf = 0;
    const apply = () => {
      const m: SoundMode = ad ? mode : "original";
      const g = soundGains(m, v.currentTime * 1000, cues);
      v.muted = g.video === 0;
      if (g.video > 0) v.volume = Math.max(0, Math.min(1, g.video));
      if (!a) return;
      if (g.ad === 0 || v.paused || (a.duration && v.currentTime >= a.duration)) {
        if (!a.paused) a.pause();
        return;
      }
      if (a.paused) {
        // Starting (or after a pause): line up first, then play at the picture's speed.
        if (Math.abs(a.currentTime - v.currentTime) > 0.05) { a.currentTime = v.currentTime; lastJump.current = performance.now(); }
        a.playbackRate = v.playbackRate;
        a.play().catch(() => {});
        return;
      }
      const step = syncStep((v.currentTime - a.currentTime) * 1000, v.playbackRate, a.playbackRate, performance.now() - lastJump.current);
      if (step.jump) { a.currentTime = v.currentTime; lastJump.current = performance.now(); corrections.current++; }
      if (Math.abs(a.playbackRate - step.rate) > 1e-6) {
        if (Math.abs(a.playbackRate - v.playbackRate) < 1e-6) nudges.current++;
        a.playbackRate = step.rate;
      }
    };
    const loop = () => { apply(); raf = requestAnimationFrame(loop); };
    const start = () => { cancelAnimationFrame(raf); loop(); };
    const stop = () => { cancelAnimationFrame(raf); apply(); };
    // A new speed (owner's test, Dec 7, 2026: at 1.5x the narrator ran behind the
    // subtitles until a pause and play). The browser keeps playing sound it made
    // at the old speed, so a quick pause empties it; apply() starts it again.
    // A pause, not a jump: a jump fetches the file again and, on a slow
    // connection, kept falling behind (tested).
    const rate = () => {
      if (a && !a.paused) { a.pause(); a.playbackRate = v.playbackRate; }
      apply();
    };
    const events: [string, () => void][] = [["play", start], ["pause", stop], ["ended", stop], ["seeked", apply], ["ratechange", rate]];
    events.forEach(([e, h]) => v.addEventListener(e, h));
    if (!v.paused) start(); else apply();
    return () => {
      cancelAnimationFrame(raf);
      events.forEach(([e, h]) => v.removeEventListener(e, h));
      a?.pause();
      v.muted = false;
      v.volume = 1;
    };
  }, [videoRef, ad, mode, mixer]);

  const choose = (m: SoundMode) => {
    // iOS: start and stop the voice-over inside the tap, so it may play later.
    const a = audio.current;
    if (a && m !== "original" && a.paused) a.play().then(() => { if (videoRef.current?.paused) a.pause(); }).catch(() => {});
    setMode(m);
  };
  const options: { id: SoundMode; label: string; hint: string }[] = [
    { id: "original", label: tx("Original"), hint: tx("The video's own sound") },
    { id: "with_ad", label: tx("+AD"), hint: tx("The video's sound with the audio description") },
    { id: "ad_only", label: tx("AD only"), hint: tx("The audio description alone") },
  ];
  const building = !!info.data?.building;
  const failed = !!info.data?.buildFailed;
  const locked = (id: SoundMode) => id !== "original" && !ad;
  const shown: SoundMode = ad ? mode : "original";
  useEffect(() => { onCaptions?.(subs[shown] ? SUBTITLES_OF[shown] : "off"); }, [onCaptions, subs, shown]);
  // A Subtitles switch picks its sound too, so what is read matches what is heard.
  const toggleSubs = (id: SoundMode) => {
    if (shown !== id) { choose(id); setSubs((s) => ({ ...s, [id]: true })); }
    else setSubs((s) => ({ ...s, [id]: !s[id] }));
  };
  return (
    <div className="px-3 pt-2">
      {showSync && <SyncReadout videoRef={videoRef} audio={audio} corrections={corrections} nudges={nudges} />}
      {!mixer && (
        <div role="radiogroup" aria-label={tx("Sound")} className="grid grid-cols-3 gap-1 rounded-md bg-gray-100 p-1" data-testid="library-sound">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={shown === o.id}
              aria-disabled={locked(o.id)}
              disabled={locked(o.id)}
              title={locked(o.id) ? tx("The AD track isn't ready yet") : o.hint}
              data-testid={`library-sound-${o.id}`}
              onClick={() => choose(o.id)}
              className={`min-h-9 rounded px-2 text-xs font-semibold uppercase tracking-wide transition-colors ${shown === o.id ? "bg-brand-night text-white shadow-sm" : locked(o.id) ? "cursor-not-allowed text-gray-400" : "text-gray-700 hover:bg-white"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
      {!mixer && (
        <div className="mt-1 grid grid-cols-3 gap-1 px-1" data-testid="library-subtitles">
          {options.map((o) => {
            const on = shown === o.id && !!subs[o.id];
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={on}
                disabled={locked(o.id)}
                title={locked(o.id) ? tx("The AD track isn't ready yet") : tx("Subtitles for {{sound}}", { sound: o.label })}
                data-testid={`library-subtitles-${o.id}`}
                onClick={() => toggleSubs(o.id)}
                className={`inline-flex min-h-8 items-center justify-center gap-1 rounded border px-1 text-xs transition-colors ${on ? "border-brand-night bg-brand-night/10 font-semibold text-brand-night" : locked(o.id) ? "cursor-not-allowed border-transparent text-gray-300" : "border-gray-200 text-gray-600 hover:bg-gray-50"}`}
              >
                <Captions className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{on ? tx("Subtitles on") : tx("Subtitles off")}</span>
              </button>
            );
          })}
        </div>
      )}
      {!ad && !info.isLoading && (
        failed ? (
          <p role="alert" className="mt-1.5 rounded-md bg-red-50 p-2 text-xs text-red-800" data-testid="library-sound-failed">
            {tx("The AD track couldn't be built. Open the editor and click Finalize again, or try in a few minutes.")}
          </p>
        ) : building ? (
          <p role="status" className="mt-1.5 flex items-center gap-1.5 text-xs text-gray-600" data-testid="library-sound-building">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {tx("Building the AD track from the locked takes… +AD and AD only open when it's done.")}
          </p>
        ) : (
          <div className="mt-1.5 rounded-md bg-amber-50 p-2 text-xs text-amber-900" data-testid="library-sound-not-ready">
            <p className="flex items-center gap-1.5 font-medium"><Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{tx("The AD track isn't done yet, so +AD and AD only are off.")}</p>
            <p className="mt-1">{tx("To make it ready, open the editor and:")}</p>
            <ol className="ml-4 mt-0.5 list-decimal space-y-0.5">
              <li>{tx("Approve every description (Approve all helps).")}</li>
              <li>{tx("Open Final export and click Lock all approved; fix anything it lists.")}</li>
              <li>{tx("Click Finalize in the top bar.")}</li>
            </ol>
          </div>
        )
      )}
      {ad && (
        <button
          type="button"
          onClick={() => setMixer((m) => !m)}
          aria-expanded={mixer}
          data-testid="library-mixer-toggle"
          className="mt-1.5 inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          {mixer ? tx("Close mixer") : tx("Mixer")}
        </button>
      )}
      {ad && mixer && <StemPlayer videoRef={videoRef} fileId={fileId} library />}
      {synced && <audio ref={audio} src={`/api/script/${fileId}/ad-track.wav?v=${encodeURIComponent(ad.builtAt ?? "")}`} preload="none" />}
    </div>
  );
}

/**
 * Timing readout (owner's test, Dec 7, 2026: subtitles drifting from the
 * narrator over time). Shown only with ?sync=1: the picture's time, the
 * narrator's, the gap between them, speeds, and how many times the narrator
 * was pulled back in step.
 */
function SyncReadout({ videoRef, audio, corrections, nudges }: { videoRef: RefObject<HTMLVideoElement>; audio: RefObject<HTMLAudioElement>; corrections: { current: number }; nudges: { current: number } }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 250); return () => window.clearInterval(t); }, []);
  const v = videoRef.current, a = audio.current;
  if (!v) return null;
  const gap = a && !a.paused ? a.currentTime - v.currentTime : null;
  return (
    <p className="mb-2 rounded bg-gray-900 px-2 py-1 font-mono text-xs text-white tabular-nums" data-testid="sync-readout" aria-live="off">
      {tx("Picture")} {v.currentTime.toFixed(2)}s ×{v.playbackRate} · {tx("Narrator")} {a ? `${a.currentTime.toFixed(2)}s ×${+a.playbackRate.toFixed(2)}` : "–"}
      {" · "}{tx("Off by")} {gap === null ? "–" : `${gap.toFixed(2)}s`} · {tx("Jumps")} {corrections.current} · {tx("Nudges")} {nudges.current}
    </p>
  );
}
