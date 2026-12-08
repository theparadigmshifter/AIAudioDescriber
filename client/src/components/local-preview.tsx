/**
 * Watch a video (or listen to audio) straight from the person's own computer
 * while it uploads and transcribes (owner's go, Dec 8, 2026): a quick check
 * that it's the right file and cut. Nothing extra is sent anywhere; the file
 * plays from the browser's own copy and is let go when the preview closes.
 */
import { useEffect, useState } from "react";
import { t as tx } from "@/i18n";

export function LocalPreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  const [cantPlay, setCantPlay] = useState(false);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    setCantPlay(false);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  if (!url) return null;
  if (cantPlay) {
    return <p className="mt-2 text-xs text-gray-600" data-testid="local-preview-cant-play">{tx("This browser can't play this file here. It still uploads and works as usual.")}</p>;
  }
  const label = tx("Preview of {{name}}", { name: file.name });
  return file.type.startsWith("audio/") ? (
    <audio src={url} controls preload="metadata" className="mt-2 w-full" aria-label={label} onError={() => setCantPlay(true)} data-testid="local-preview" />
  ) : (
    <video
      src={url}
      controls
      playsInline
      preload="metadata"
      className="mt-2 max-h-56 w-full rounded-md bg-black"
      aria-label={label}
      onError={() => setCantPlay(true)}
      data-testid="local-preview"
    />
  );
}
