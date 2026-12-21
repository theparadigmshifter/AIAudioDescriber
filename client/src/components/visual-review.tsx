import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, ScanEye } from "lucide-react";
import type { SceneEvidence } from "@shared/cue-evidence";
import { evidenceScore, visualFit, visualQc2, visualQc, visualReport, type VisualHint } from "@shared/visual-review";
import { Button } from "@/components/ui/button";
import { t as tx } from "@/i18n";

function wording(kind: VisualHint["kind"]) {
  switch (kind) {
    case "brows_up": return tx("Eyebrows lift.");
    case "eyes_close": return tx("Eyes close.");
    case "smile": return tx("The corners of the mouth lift.");
    case "smile_fades": return tx("The corners of the mouth fall.");
    case "turn_left": return tx("A face turns to the left.");
    case "turn_right": return tx("A face turns to the right.");
    case "hand_up": return tx("A hand rises above shoulder height.");
    case "hand_down": return tx("A hand drops below shoulder height.");
    case "face_each_other": return tx("Two people turn toward each other.");
    case "pan_right": return tx("The view shifts right.");
    case "pan_left": return tx("The view shifts left.");
    case "tilt_up": return tx("The view shifts up.");
    case "tilt_down": return tx("The view shifts down.");
    case "widen": return tx("The view widens.");
    case "tighten": return tx("The view moves closer.");
  }
}

export function VisualReview({ scene, fileId, anchor, currentMs, time, seek }: {
  scene: SceneEvidence; fileId: number; anchor: number; currentMs: number;
  time: (ms: number) => string; seek: (ms: number) => void;
}) {
  const [center, setCenter] = useState(anchor);
  const inRange = currentMs >= scene.scan.startMs && currentMs < scene.scan.endMs;
  const query = useQuery({
    queryKey: ["visual-check", fileId, scene.revision, scene.segmentId, center],
    enabled: false, retry: false, gcTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`/api/script/${fileId}/segments/${scene.segmentId}/visual-check`, {
        method: "POST", credentials: "include", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-NarrateCue-Visual-QC": "2" },
        body: JSON.stringify({ revision: scene.revision, anchorMs: center }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json();
      // Older servers return the original strict v1 report with no scores.
      const result = body?.version === "visual-review-1"
        ? { report: visualReport.parse(body), checks: undefined, objects: [] }
        : body?.version === "visual-qc-1" ? { ...visualQc.parse(body), objects: [] } : visualQc2.parse(body);
      const { report } = result;
      if (report.projectRef !== scene.projectRef || report.revision !== scene.revision ||
          report.segmentId !== scene.segmentId || report.anchorMs !== center ||
          report.samplesMs.some(t => t < scene.scan.startMs || t >= scene.scan.endMs)) throw new Error("409");
      return result;
    },
  });
  const busy = query.isFetching;
  const result = !busy && !query.isError ? query.data : undefined;
  const report = result?.report;
  const count = result ? result.report.hints.length + result.objects.length : 0;
  const message = busy ? tx("Looking for gestures, expressions and camera movement…")
    : query.isError ? (query.error.message === "503" ? tx("Local vision is not installed. Scene timing is still available.")
      : query.error.message === "409" ? tx("The project changed. Reload the script and check again.")
      : query.error.message === "429" ? tx("Another scene check is running. Try again shortly.")
      : tx("Could not inspect these frames. Try another moment."))
    : !report ? tx("Checks up to two seconds on either side. No external AI calls.")
    : !count ? tx("No clear movement found. Subtle actions may still be present.")
    : count === 1 ? tx("One suggestion from {{frames}} frames. Verify the change before using it.", { frames: report.samplesMs.length })
    : tx("{{n}} suggestions from {{frames}} frames. Verify each change before using it.", { n: count, frames: report.samplesMs.length });

  return <section className="space-y-2 rounded-lg border p-2.5" aria-label={tx("Visual review")} data-testid="visual-review">
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" className="h-auto max-w-full whitespace-normal text-xs"
        aria-disabled={busy} onClick={() => { if (!busy) void query.refetch(); }}>
        <ScanEye aria-hidden="true" className="mr-1.5 h-4 w-4 shrink-0" />
        {tx("Interpret movement at {{time}}", { time: time(center) })}
      </Button>
      <button type="button" className="min-h-7 underline disabled:no-underline disabled:opacity-60"
        disabled={busy || !inRange || currentMs === center} onClick={() => setCenter(currentMs)}>
        {tx("Use playhead")}
      </button>
    </div>
    <p role="status" aria-live="polite">{message}</p>
    {report && result && result.objects.length > 0 && <ul className="divide-y" data-testid="object-hints">
      {result.objects.map(({ kind, before, focus, after, gap }) => {
        const [start, key, end] = [before, focus, after].map(i => report.samplesMs[i]);
        const speech = scene.protected.some(r => r.reason === "speech" && r.startMs <= end && start < r.endMs);
        return <li key={kind + focus} className="space-y-1.5 py-2">
          <p className="font-medium">{tx("Possible object movement")}{speech && tx(" · during speech")}</p>
          <p className="text-sm font-semibold">{kind === "possible_handoff" ? tx("Check whether an object changes hands.")
            : kind === "toward_mouth" ? tx("Check whether an object moves toward the mouth.")
            : tx("Check whether an object moves away from the mouth.")}</p>
          {gap && <p>{tx("Tracking paused briefly. Check that the object stays the same.")}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="min-h-7 underline" onClick={() => seek(start)}>
              {tx("Before {{t}}", { t: time(start) })}
            </button>
            <button type="button" className="min-h-7 underline" onClick={() => seek(key)}>
              {tx("Key frame {{t}}", { t: time(key) })}
            </button>
            <button type="button" className="min-h-7 underline" onClick={() => seek(end)}>
              {tx("After {{t}}", { t: time(end) })}
            </button>
          </div>
        </li>;
      })}
    </ul>}
    {report && report.hints.length > 0 && <ul className="divide-y" data-testid="visual-hints">
      {report.hints.map((hint, index) => {
        const text = wording(hint.kind);
        const check = result?.checks?.[index];
        const { before, after, chars, window, duringSpeech, cutBeforePause } = visualFit(scene, report, index, text);
        return <li key={index} className="space-y-1.5 py-2">
          <p className="flex flex-wrap items-center gap-1 font-medium">
            <Eye aria-hidden="true" className="h-3.5 w-3.5" />
            {hint.region === "left" ? tx("On the left") : hint.region === "right" ? tx("On the right")
              : hint.region === "pair" ? tx("Interaction") : tx("Possible movement")}
            {duringSpeech && tx(" · during speech")}
          </p>
          <p className="text-sm font-semibold">{text}</p>
          {check && <p data-testid="movement-evidence" className="text-xs leading-relaxed">
            <span className="block font-semibold">{tx("Frame evidence · {{score}} of 3", { score: evidenceScore(check) })}</span>
            {" "}{check.earlier && check.later ? tx("The movement holds with an earlier start and a later end.")
              : check.earlier ? tx("The movement also holds with an earlier start.")
              : check.later ? tx("The movement also holds with a later end.")
              : tx("Only the selected frames support this movement.")}
          </p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="min-h-7 underline" onClick={() => seek(before)}>
              {tx("Before {{t}}", { t: time(before) })}
            </button>
            <button type="button" className="min-h-7 underline" onClick={() => seek(after)}>
              {tx("After {{t}}", { t: time(after) })}
            </button>
          </div>
          {cutBeforePause && <p>{tx("The shot changes before this pause. Check the context.")}</p>}
          {window ? <button type="button" onClick={() => seek(window.startMs)}
            className="min-h-8 w-full rounded bg-blue-50 p-2 text-left text-blue-900 hover:underline dark:bg-blue-950 dark:text-blue-100">
            {tx("Possible start {{t}} · {{n}} of {{max}} characters", { t: time(window.startMs), n: chars, max: window.maxChars })}
          </button> : <p>{tx("No later pause fits this wording.")}</p>}
        </li>;
      })}
    </ul>}
  </section>;
}
