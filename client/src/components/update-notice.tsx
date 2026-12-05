import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

import { t as tx } from "@/i18n";
/** How often an open tab asks which build the server runs. */
const CHECK_EVERY_MS = 5 * 60 * 1000;

async function serverVersion(): Promise<string | null> {
  try {
    const res = await fetch("/api/version", { cache: "no-store" });
    if (!res.ok) return null;
    const out = await res.json();
    return typeof out?.version === "string" ? out.version : null;
  } catch {
    return null; // offline or mid-release: try again later
  }
}

/**
 * After a release, a tab that is already open still runs the old page. This
 * notices (every few minutes, and when the tab comes back into view) and
 * offers a reload. It never reloads by itself, so nothing being typed is lost.
 */
export function UpdateNotice() {
  const loaded = useRef<string | null>(null);
  const [newer, setNewer] = useState(false);

  useEffect(() => {
    let stopped = false;
    const check = async () => {
      const v = await serverVersion();
      if (stopped || !v) return;
      if (loaded.current === null) loaded.current = v;
      else if (v !== loaded.current) setNewer(true);
    };
    check();
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!newer) return null;
  return (
    <div role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-3 rounded-lg border bg-white px-4 py-2 shadow-lg text-sm">
      <span>{tx("A new version is available")}</span>
      <Button size="sm" className="h-7" onClick={() => window.location.reload()}>
        <RefreshCw className="h-3.5 w-3.5 mr-1" aria-hidden="true" /> {tx("Reload")}
      </Button>
    </div>
  );
}
