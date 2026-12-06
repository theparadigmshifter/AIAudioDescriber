import { useEffect, useRef, useState } from "react";
import { FileAudio, Loader2, VideoOff } from "lucide-react";

import { t as tx } from "@/i18n";
import { LibrarySound } from "./library-sound";

// Labels are read as the menu is drawn, in the app's language.
const CAPTIONS = [
  { mode: "dialogue", label: () => tx("Dialogue") },
  { mode: "all", label: () => tx("Dialogue + AD") },
  { mode: "ad", label: () => tx("AD only") },
] as const;
/**
 * A Library card's video, with the browser's own play controls. The private
 * (presigned) link is asked for only once the card scrolls into view, and the
 * video loads just enough to show its very first frame (so a burned-in
 * timecode can be read) until someone presses play.
 */
export function LibraryPreview({ fileId, title, isAudio }: { fileId: number; title: string; isAudio: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string | null | undefined>(undefined); // undefined: not asked yet; null: no video
  const [failed, setFailed] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  // Fresh captions each time the page opens (they follow the script and its takes).
  const [opened] = useState(() => Date.now());

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return setVisible(true);
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setVisible(true);
        io.disconnect();
      }
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let gone = false;
    fetch(`/api/script/${fileId}/media`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((out: { url: string | null }) => !gone && setUrl(out.url))
      .catch(() => !gone && setFailed(true));
    return () => { gone = true; };
  }, [visible, fileId]);

  const playable = !failed && typeof url === "string" && !isAudio;
  return (
    <div>
    <div ref={box} className="relative aspect-video w-full overflow-hidden bg-brand-night">
      {failed || url === null ? (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-white/70">
          <VideoOff className="h-8 w-8" aria-hidden="true" />
          <span className="text-xs">{url === null ? tx("The video is no longer stored") : tx("Preview isn't available")}</span>
        </div>
      ) : url === undefined ? (
        <div className="flex h-full items-center justify-center text-white/60" role="status">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
          <span className="sr-only">{tx("Loading preview")}</span>
        </div>
      ) : isAudio ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 px-4">
          <FileAudio className="h-10 w-10 text-brand-cyan" aria-hidden="true" />
          <audio src={url} controls preload="none" className="w-full" aria-label={tx("Play {{title}}", { title })} onError={() => setFailed(true)} />
        </div>
      ) : (
        <video
          ref={video}
          src={`${url}#t=0.001`}
          controls
          preload="metadata"
          playsInline
          className="h-full w-full object-contain"
          aria-label={tx("Preview of {{title}}", { title })}
          onError={() => setFailed(true)}
        >
          {/* Captions (owner, Dec 6, 2026): the same choices as the editor's video, whatever the
              sound (Original, +AD, AD only), in the player's own captions menu, full screen too.
              Descriptions last as long as their voice-over. */}
          {CAPTIONS.map((c) => (
            <track key={c.mode} kind="subtitles" label={c.label()} src={`/api/script/${fileId}/captions.vtt?mode=${c.mode}&v=${opened}`} />
          ))}
        </video>
      )}
    </div>
    {playable && <LibrarySound fileId={fileId} videoRef={video} />}
    </div>
  );
}
