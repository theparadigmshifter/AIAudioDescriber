/**
 * Library sound choice (owner, Dec 6, 2026): watch a project with its original
 * sound, with the audio description (+AD), or the description alone (AD only).
 * Shown once the project's AD track is built. The AD voice-over plays in an
 * <audio> element kept in step with the card's video, like the editor's stem
 * player; the original dips under each line with +AD, and is muted for AD only.
 *
 * Phones: iPhones ignore volume on a video (mute still works), so +AD plays the
 * original at full volume there. The voice-over is unlocked inside the tap on a
 * choice, so iOS lets it start when the video plays.
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { t as tx } from "@/i18n";
import { soundGains, type SoundMode } from "./stem-player-math";

const MAX_DRIFT_S = 0.15;
const STORE = "narratecue-library-sound";

interface AdInfo { built: boolean; builtAt?: string; current?: boolean; cues?: { startMs: number; endMs: number }[] }

export function LibrarySound({ fileId, videoRef }: { fileId: number; videoRef: RefObject<HTMLVideoElement> }) {
  const info = useQuery<AdInfo>({ queryKey: [`/api/script/${fileId}/ad-track/info`], staleTime: 60_000, retry: false });
  const [mode, setMode] = useState<SoundMode>(() => (localStorage.getItem(`${STORE}-${fileId}`) as SoundMode) || "original");
  const audio = useRef<HTMLAudioElement>(null);
  const ad = info.data?.built ? info.data : null;

  useEffect(() => { localStorage.setItem(`${STORE}-${fileId}`, mode); }, [fileId, mode]);

  useEffect(() => {
    const v = videoRef.current, a = audio.current;
    if (!v) return;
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
      if (Math.abs(a.currentTime - v.currentTime) > MAX_DRIFT_S) a.currentTime = v.currentTime;
      if (a.playbackRate !== v.playbackRate) a.playbackRate = v.playbackRate;
      if (a.paused) a.play().catch(() => {});
    };
    const loop = () => { apply(); raf = requestAnimationFrame(loop); };
    const start = () => { cancelAnimationFrame(raf); loop(); };
    const stop = () => { cancelAnimationFrame(raf); apply(); };
    const events: [string, () => void][] = [["play", start], ["pause", stop], ["ended", stop], ["seeked", apply], ["ratechange", apply]];
    events.forEach(([e, h]) => v.addEventListener(e, h));
    if (!v.paused) start(); else apply();
    return () => {
      cancelAnimationFrame(raf);
      events.forEach(([e, h]) => v.removeEventListener(e, h));
      a?.pause();
      v.muted = false;
      v.volume = 1;
    };
  }, [videoRef, ad, mode]);

  if (!ad) return null;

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
  return (
    <div className="px-3 pt-2">
      <div role="radiogroup" aria-label={tx("Sound")} className="grid grid-cols-3 gap-1 rounded-md bg-gray-100 p-1" data-testid="library-sound">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={mode === o.id}
            title={o.hint}
            data-testid={`library-sound-${o.id}`}
            onClick={() => choose(o.id)}
            className={`min-h-9 rounded px-2 text-xs font-semibold uppercase tracking-wide transition-colors ${mode === o.id ? "bg-brand-night text-white shadow-sm" : "text-gray-700 hover:bg-white"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {ad.current === false && <p className="mt-1 text-xs text-gray-600">{tx("The AD track is older than the script: rebuild it in the editor to hear the latest lines.")}</p>}
      <audio ref={audio} src={`/api/script/${fileId}/ad-track.wav?v=${encodeURIComponent(ad.builtAt ?? "")}`} preload="none" />
    </div>
  );
}
