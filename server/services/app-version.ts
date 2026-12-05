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

export function appVersion(): string {
  return version;
}
