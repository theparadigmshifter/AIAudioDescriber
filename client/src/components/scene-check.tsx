import { useQuery, useQueryClient } from "@tanstack/react-query";
import { inspectCue, sceneEvidence, type SceneEvidence } from "@shared/cue-evidence";
import { elapsedClock } from "@shared/timecode";
import { t as tx } from "@/i18n";
import { VisualReview } from "./visual-review";
import { Button } from "@/components/ui/button";

const seconds = (ms: number) => (ms / 1000).toFixed(3);
const elapsed = (ms: number) => elapsedClock(ms) + "." + String(ms % 1000).padStart(3, "0");

export function SceneCheck({ fileId, row, seek, useTimecode, show, revision, currentMs }: {
  currentMs: number;
  revision: number;
  fileId: number;
  row: { id: number; startMs: number; endMs: number };
  seek: (ms: number) => void;
  useTimecode: boolean;
  show: (ms: number) => string;
}) {
  const time = useTimecode ? show : elapsed;
  const range = (r: { startMs: number; endMs: number }) => time(r.startMs) + " – " + time(r.endMs);
  // The editor remounts its panels on rotation. Keep only the current saved
  // revision's inspection across that remount. A check always requires a click.
  const client = useQueryClient();
  const queryKey = ["scene-check", fileId, row.id, row.startMs, row.endMs, revision];
  type Preview = { evidence: SceneEvidence; eventId: string };
  const query = useQuery<Preview>({
    queryKey, enabled: false, retry: false, gcTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`/api/script/${fileId}/segments/${row.id}/scene-check`, {
        method: "POST", credentials: "include", cache: "no-store",
      });
      if (!res.ok) throw new Error(String(res.status));
      const evidence = sceneEvidence.parse(await res.json());
      if (evidence.segmentId !== row.id || evidence.gap.startMs !== row.startMs || evidence.gap.endMs !== row.endMs) {
        throw new Error("409");
      }
      return { evidence, eventId: "" };
    },
  });
  const busy = query.isFetching;
  const data = !busy && !query.isError ? query.data?.evidence : undefined;
  const eventId = query.data?.eventId ?? "";
  const select = (value: string) => client.setQueryData<Preview>(queryKey, old => old && { ...old, eventId: value });
  const error = !query.isError ? "" : query.error.message === "429"
    ? tx("Another scene check is running. Try again shortly.")
    : query.error.message === "409" ? tx("The project changed. Reload the script and check again.")
    : tx("Could not check this scene. Check that the video and sound are available, then try again.");

  const selected = data?.events.find(e => e.eventId === eventId);
  const result = data && inspectCue(data, data, eventId || undefined);
  const windows = result?.windows ?? [];
  const takeMs = data?.take?.durationMs;
  const fits = windows.some(w => w.startMs <= row.startMs && row.startMs + (takeMs ?? 0) <= w.endMs);
  const status = busy ? tx("Checking picture and sound…") : error || (data ? (
    !windows.length ? tx("No continuous pause fits here. Review the timing.") :
    tx("Possible narration windows: {{n}}", { n: windows.length })
  ) : "");
  const sources = {
    script: tx("Script dialogue"), detector: tx("Detected speech"),
    levels: tx("Sound rise"), unread: tx("Unchecked audio"),
  };
  return (
    <div className="mt-3 space-y-2 border-t pt-3 text-xs" data-testid="scene-check">
      <Button type="button" variant="outline" size="sm" className="h-auto whitespace-normal text-xs"
        aria-disabled={busy} onClick={() => { if (!busy) void query.refetch(); }}>
        {tx("Check scene and dialogue")}
      </Button>
      <p role="status" aria-live="polite" className="font-medium">{status}</p>
      {data && <>
        <p>{tx("Saved line only. Choose a picture change to look for space after it. Jump buttons only move the playhead.")}</p>
        {data.events.length ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 max-w-full">
              <span className="block font-medium">{tx("Picture change")}</span>
              <select value={eventId} onChange={e => select(e.target.value)}
                className="mt-1 block h-9 w-full rounded border bg-background px-2" data-testid="scene-picture">
                <option value="">{tx("Any time in this line")}</option>
                {data.events.map(event => {
                  const talking = data.protected.some(r => r.reason === "speech" && r.startMs <= event.startMs && event.startMs < r.endMs);
                  return <option key={event.eventId} value={event.eventId}>
                    {time(event.startMs)} · {event.kind === "cut" ? tx("Possible cut") : tx("Picture change")}{talking ? tx(" · during speech") : ""}
                  </option>;
                })}
              </select>
            </label>
            <Button type="button" size="sm" variant="outline" disabled={!selected}
              onClick={() => selected && seek(selected.startMs)}>{tx("Jump to picture")}</Button>
          </div>
        ) : <p>{tx("No clear picture change detected. Check for subtle action.")}</p>}
        <VisualReview key={data.revision + eventId} scene={data} fileId={fileId}
          anchor={selected?.startMs ?? row.startMs} currentMs={currentMs} time={time} seek={seek} />
        {data.protected.some(r => r.source === "unread") && <p className="font-medium text-amber-700">
          {tx("Only part of this line could be checked. Unchecked audio is excluded.")}
        </p>}
        {data.speechSource === "unavailable" && <p className="font-medium text-amber-700">
          {tx("Speech detector unavailable. Check for missing dialogue by ear.")}
        </p>}
        {takeMs !== undefined ? <p className="font-medium">{fits
          ? tx("Saved take fits at its current start ({{s}} s).", { s: seconds(takeMs) })
          : tx("Saved take conflicts at its current start ({{s}} s).", { s: seconds(takeMs) })}</p>
          : <p>{tx("No matching saved take. Listen to check the actual length.")}</p>}
        {windows.length > 0 && <ul className="space-y-1" data-testid="scene-windows">
          {windows.map(w => <li key={w.startMs}>
            <button type="button" className="w-full rounded-md border bg-blue-50 p-2 text-left text-blue-900 hover:underline dark:bg-blue-950 dark:text-blue-100"
              onClick={() => seek(w.startMs)}>
              <span className="block font-mono">{tx("Jump to {{range}}", { range: range(w) })}</span>
              {tx("{{s}} s · up to {{n}} characters", { s: seconds(w.endMs - w.startMs), n: w.maxChars })}
              {takeMs !== undefined && (takeMs <= w.endMs - w.startMs ? tx(" · take fits") : tx(" · take too long"))}
            </button>
          </li>)}
        </ul>}
        <details>
          <summary className="cursor-pointer font-medium">{tx("Protected sounds and dialogue ({{n}})", { n: data.protected.length })}</summary>
          <p className="my-1">{data.speechSource === "dialogue" ? tx("Speech checked on the dialogue stem.") :
            data.speechSource === "programme" ? tx("Speech checked on the original soundtrack.") : tx("Script and sound levels only.")}</p>
          <ul>{data.protected.map((r, i) => <li key={i}>
            <button type="button" className="py-1 text-left underline" onClick={() => seek(r.startMs)}>
              {sources[r.source]} · {range(r)}
            </button>
          </li>)}</ul>
        </details>
        <p>{tx("Review by eye and ear. Quiet details can be missed. No timing or approval was changed.")}</p>
      </>}
    </div>
  );
}
