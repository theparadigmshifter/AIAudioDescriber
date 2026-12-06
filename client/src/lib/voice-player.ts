/**
 * One voice player for every voice-over the app plays outside the video
 * (owner's iPhone test, Dec 6, 2026).
 *
 * - iPhones only let a page start sound from inside a tap. Play fetches the
 *   voice first, so by the time it is ready the tap is over and Safari refuses
 *   (NotAllowedError, "Could not preview this line"). `unlockVoice()` is called
 *   first thing in the tap: it starts this one player on a tiny silent sound,
 *   and from then on iOS lets it play.
 * - One player: loading a new voice stops the one before and tells its owner,
 *   so two voices never sound together.
 *
 * `unlockMedia()` does the same for a video or an AD track element (started
 * muted inside a tap, then paused), and `useUnlockOnTap()` does it on the
 * first tap anywhere on the page, for players that start later by themselves.
 */
import { useEffect, type RefObject } from "react";

// 0.01 s of silence (8 kHz, 8-bit mono WAV).
const SILENT = "data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";

let player: HTMLAudioElement | null = null;
let current: { url: string; onStop?: () => void } | null = null;

function el(): HTMLAudioElement {
  if (!player) {
    player = new Audio();
    player.preload = "auto";
    player.setAttribute("playsinline", "");
  }
  return player;
}

/** Stops whatever voice is playing and tells its owner. */
export function stopVoice(): void {
  const c = current;
  current = null;
  player?.pause();
  if (c) {
    URL.revokeObjectURL(c.url);
    c.onStop?.();
  }
}

/** Call first thing in a tap that will play a voice later: stops the last one and unlocks the player on iPhones. */
export function unlockVoice(): void {
  stopVoice();
  const a = el();
  if (a.dataset.unlocked) return;
  a.dataset.unlocked = "1";
  a.src = SILENT;
  a.play().catch(() => { /* a newer voice took over, or not a tap: nothing to do */ });
}

/**
 * Loads a voice into the one player (stopping any other), ready to play.
 * `onStop` runs if another voice takes over. `release` stops it if it's still the one loaded.
 */
export async function loadVoice(blob: Blob, onStop?: () => void): Promise<{ audio: HTMLAudioElement; release: () => void }> {
  stopVoice();
  const a = el();
  const url = URL.createObjectURL(blob);
  const mine = { url, onStop };
  current = mine;
  const release = () => {
    if (current !== mine) return;
    current = null;
    a.pause();
    URL.revokeObjectURL(url);
  };
  a.onended = null;
  a.src = url;
  await new Promise<void>((resolve, reject) => {
    a.onloadedmetadata = () => resolve();
    a.onerror = () => reject(new Error("Could not load the voice-over"));
    a.load();
  });
  return { audio: a, release };
}

/** Loads and plays a voice at once; frees it when it ends. */
export async function playVoice(blob: Blob): Promise<void> {
  const { audio, release } = await loadVoice(blob);
  audio.onended = release;
  await audio.play();
}

/**
 * Lets a video or audio element play later on an iPhone: started muted inside
 * a tap and paused again. Resolves once done; wait for it before playing.
 */
export function unlockMedia(m: HTMLMediaElement | null | undefined): Promise<void> {
  if (!m || m.dataset.unlocked) return Promise.resolve();
  m.dataset.unlocked = "1";
  if (!m.paused) return Promise.resolve();
  const wasMuted = m.muted;
  m.muted = true;
  const p = m.play();
  if (!p) { m.pause(); m.muted = wasMuted; return Promise.resolve(); }
  return p.then(() => { m.pause(); }).catch(() => { delete m.dataset.unlocked; }).finally(() => { m.muted = wasMuted; });
}

/** Unlocks the element on the first tap or key press anywhere on the page. */
export function useUnlockOnTap(ref: RefObject<HTMLMediaElement>): void {
  useEffect(() => {
    const events = ["touchend", "click", "keydown"] as const;
    const on = () => {
      const m = ref.current;
      if (!m || m.dataset.unlocked) return;
      void unlockMedia(m);
    };
    events.forEach((e) => document.addEventListener(e, on, { capture: true }));
    return () => events.forEach((e) => document.removeEventListener(e, on, { capture: true }));
  }, [ref]);
}
