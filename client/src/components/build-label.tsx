import { useQuery } from "@tanstack/react-query";
import { t as tx } from "@/i18n";

interface VersionInfo { version: string; build: { number: string; sha: string } | null }

/**
 * Which release this page came from, for a quick eye check after a merge
 * (owner, Dec 7, 2026): "Build 143 · 980ca24", the release counter and the
 * merge's short code on GitHub. Read once, when the page loads; a newer
 * release shows the "new version" notice instead.
 */
export function BuildLabel({ className = "" }: { className?: string }) {
  const { data } = useQuery<VersionInfo>({ queryKey: ["/api/version"], staleTime: Infinity, retry: false });
  if (!data) return null;
  const b = data.build;
  const text = b ? [b.number && `${tx("Build")} ${b.number}`, b.sha].filter(Boolean).join(" · ") : `${tx("Build")} ${data.version}`;
  return <span className={`tabular-nums ${className}`} data-testid="build-label">{text}</span>;
}
