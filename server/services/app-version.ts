/**
 * Which build of the app this server is running, so open browser tabs can
 * notice a release and offer "Reload". In production it is a short hash of
 * the built index.html (which names the build's hashed script files), so it
 * changes exactly when the page changes. In development it never changes.
 */
import crypto from "crypto";
import fs from "fs";

let version = "dev";

/** A short fingerprint of a page's contents. */
export function fingerprint(html: string): string {
  return crypto.createHash("sha256").update(html).digest("hex").slice(0, 12);
}

/** Called once at start-up by the production static server. */
export function setAppVersionFrom(indexHtmlPath: string): void {
  try {
    version = fingerprint(fs.readFileSync(indexHtmlPath, "utf8"));
  } catch {
    version = "dev";
  }
}

/** The release as people read it ("Build 143 · 980ca24"), or null outside a release build. */
export function appBuild(): { number: string; sha: string } | null {
  const number = (process.env.APP_BUILD_NUMBER ?? "").trim(), sha = (process.env.APP_BUILD_SHA ?? "").trim();
  return number || sha ? { number, sha } : null;
}

export function appVersion(): string {
  return version;
}
