import { AlertTriangle, VideoOff } from "lucide-react";
import { MEDIA_RETENTION } from "@shared/constants";
import type { MediaStatus } from "@shared/media-retention";

import { t as tx, formatLocale } from "@/i18n";
const day = (iso: string) => new Date(iso).toLocaleDateString(formatLocale(), { day: "numeric", month: "short", year: "numeric" });

/** Warns before a project's video is deleted, and says so once it is. Nothing for kept media. */
export function MediaExpiryNotice({ media, compact = false }: { media?: MediaStatus | null; compact?: boolean }) {
  if (!media || (media.state !== "expiring" && media.state !== "expired")) return null;

  if (media.state === "expired") {
    return (
      <div role="status" className="flex gap-2 rounded-md border border-gray-300 bg-gray-50 p-2 text-xs text-gray-700">
        <VideoOff className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
        <span>
          {tx("Video removed after")} {MEDIA_RETENTION.DAYS} {tx("days")}{media.expiresAt ? ` (${day(media.expiresAt)})` : ""}.
          {!compact && tx(" The transcript and descriptions are kept.")}
        </span>
      </div>
    );
  }

  const when = media.daysLeft === 1 ? "tomorrow" : `in ${media.daysLeft} days`;
  return (
    <div role="status" className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
      <AlertTriangle className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
      <span>
        {tx("Video will be deleted")} {when}{media.expiresAt ? ` (${day(media.expiresAt)})` : ""}.
        {!compact && tx(" Export the script and SRT before then.")}
      </span>
    </div>
  );
}
