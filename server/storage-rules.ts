import type { IStorage } from "./storage";

/**
 * A new transcript means the saved script is out of date: it is rebuilt on
 * next open, unless the writer has already written descriptions. Never
 * throw away their work. Shared by every storage so they all behave alike.
 */
export async function afterTranscriptChange(storage: IStorage, fileId: number): Promise<void> {
  const rows = await storage.getScriptSegments(fileId);
  const hasWork = rows.some((r) => r.description.trim() !== "");
  if (rows.length > 0 && !hasWork) {
    await storage.deleteScriptSegments(fileId);
  } else if (hasWork) {
    console.warn(`[storage] Transcript for file ${fileId} changed but its script has written descriptions; keeping the saved script.`);
  }
}
