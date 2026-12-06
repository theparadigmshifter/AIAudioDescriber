/**
 * Saving a file the server builds: fetched first, so a refusal (a Final export
 * that isn't ready) shows its reason instead of opening an error page.
 */
export class DownloadError extends Error {
  constructor(message: string, readonly status: number, readonly body: Record<string, unknown>) { super(message); }
}

/** Saves a blob under a name, the way a link with `download` would. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Fetches a download and saves it under the server's name; answers that name. */
export async function downloadFrom(url: string, fallbackName: string): Promise<string> {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new DownloadError(String(body.error ?? `The server answered ${res.status}`), res.status, body);
  }
  const blob = await res.blob();
  const header = res.headers.get("Content-Disposition") || "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  const plain = /filename="([^"]+)"/.exec(header);
  const name = star ? decodeURIComponent(star[1]) : plain?.[1] || fallbackName;
  saveBlob(blob, name);
  return name;
}
