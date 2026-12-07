import { useQuery } from "@tanstack/react-query";
import { RELEASE_UPDATE } from "@shared/release";
import { t as tx } from "@/i18n";

interface VersionInfo { version: string; build: { number: string; sha: string } | null }

/**
 * Which release this page came from, for a quick eye check after a merge
 * (owner, Dec 7, 2026): "Update 83", the number of the pull request that
 * released it. The build counter and code stay in the tooltip for support.
 */
export function BuildLabel({ className = "" }: { className?: string }) {
  const { data } = useQuery<VersionInfo>({ queryKey: ["/api/version"], staleTime: Infinity, retry: false });
  const b = data?.build;
  const detail = b ? [b.number && `${tx("Build")} ${b.number}`, b.sha].filter(Boolean).join(" · ") : undefined;
  return (
    <span className={`tabular-nums ${className}`} data-testid="build-label" title={detail}>
      {tx("Update {{n}}", { n: RELEASE_UPDATE })}
    </span>
  );
}
