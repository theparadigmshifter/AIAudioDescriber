import { useState } from "react";
import { Link } from "wouter";
import { AlertTriangle, CheckCircle2, Clock, Eye, Lock, Play, ShieldCheck, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LanguageSwitcher } from "@/components/language-switcher";
import { BRAND } from "@shared/brand";
import { t as tx } from "@/i18n";

/**
 * Public read-only interactive Sprint 13 demo (/demo).
 * Pre-loaded with verified synthetic Sprint 13 fixtures (narratecue-zol10-1).
 * Converts integer source milliseconds to seconds once at the simulated playhead boundary.
 * Makes zero external AI calls and mutates zero server projects.
 */
const S13_DEMO_FIXTURES = {
  handoffFormat: "narratecue-zol10-1",
  sourceCommitShort: "fdc6a72",
  scene: {
    durationMs: 20_000,
    gap: { startMs: 10_000, endMs: 14_000 },
    protectedSpeech: { startMs: 7_000, endMs: 10_000 },
    pictureEvent: { startMs: 7_500, endMs: 7_750 },
    movement: {
      beforeMs: 7_333,
      afterMs: 8_000,
      evidenceScore: 2,
      possibleStartMs: 10_000,
      maxChars: 57,
      charCount: 34,
    },
    objectQc: {
      beforeMs: 7_167,
      focusMs: 7_667,
      afterMs: 8_167,
      hasTrackingGap: true,
      reviewRequired: true,
    },
  },
  timing: {
    durationMs: 900_000,
    actionEvent: { startMs: 841_800, endMs: 842_200 },
    protectedSpeech: { startMs: 841_000, endMs: 842_400 },
    protectedChime: { startMs: 842_400, endMs: 843_000 },
    gap: { startMs: 842_400, endMs: 846_100 },
    lockedTake: { startMs: 843_000, durationMs: 2_650 },
  },
  finalSummary: {
    lines: 1,
    readyText: true,
    readyAudio: false,
    deliveryAuthorized: false,
    blockStartMs: 1_200,
  },
} as const;

type DemoScenario = "scene_qc" | "chime_timing" | "final_gate";

function formatBoundarySeconds(ms: number): string {
  return `${(ms / 1000).toFixed(3)} s`;
}

export default function DemoWorkbench() {
  const [scenario, setScenario] = useState<DemoScenario>("scene_qc");
  const [playheadMs, setPlayheadMs] = useState<number>(S13_DEMO_FIXTURES.scene.pictureEvent.startMs);
  const [announcement, setAnnouncement] = useState<string>("");

  const seekSimulated = (targetMs: number) => {
    setPlayheadMs(targetMs);
    setAnnouncement(tx("Simulated playhead moved to {{time}}.", { time: formatBoundarySeconds(targetMs) }));
  };

  const selectScenario = (next: DemoScenario, initialMs: number) => {
    setScenario(next);
    setPlayheadMs(initialMs);
    setAnnouncement(tx("Simulated playhead moved to {{time}}.", { time: formatBoundarySeconds(initialMs) }));
  };

  const durationMs =
    scenario === "chime_timing" ? S13_DEMO_FIXTURES.timing.durationMs : S13_DEMO_FIXTURES.scene.durationMs;
  const progressPct = Math.max(0, Math.min(100, (playheadMs / durationMs) * 100));

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900" data-testid="public-s13-demo">
      <header className="border-b bg-white px-4 py-3 shadow-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-lg font-bold tracking-tight text-slate-950">{BRAND.NAME}</span>
            <Badge variant="secondary" data-testid="demo-readonly-badge">
              {tx("Interactive Demo · Read-only")}
            </Badge>
            <span className="text-xs text-slate-500">
              {tx("Synthetic Sprint 13 review fixtures · zero external AI calls")}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <LanguageSwitcher className="text-xs" />
            <Link href="/">
              <Button variant="outline" size="sm" data-testid="demo-signin-link">
                {tx("Studio sign in")}
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <section className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl space-y-1.5">
              <h1 className="text-xl font-bold text-slate-950">
                {tx("Precision Audio Description Workbench (Preview)")}
              </h1>
              <p className="text-sm text-slate-600">
                {tx("Explore how NarrateCue protects dialogue and sound cues, verifies visual movement without guessing intent, and gates final delivery on human lock checks.")}
              </p>
            </div>
            <div className="rounded-lg border bg-slate-900 px-4 py-2.5 text-right text-white">
              <span className="block text-[11px] uppercase tracking-wider text-slate-300">
                {tx("Simulated source clock")}
              </span>
              <output
                data-testid="demo-simulated-playhead"
                className="font-mono text-lg font-bold text-emerald-300"
              >
                {formatBoundarySeconds(playheadMs)}
              </output>
            </div>
          </div>

          <div className="mt-4 space-y-1.5">
            <div
              className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={durationMs}
              aria-valuenow={playheadMs}
              aria-label={tx("Simulated timeline position")}
            >
              <div
                className="h-full bg-blue-600 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p role="status" aria-live="polite" className="text-xs font-medium text-blue-800">
              {announcement || tx("Choose a scenario or frame button below to inspect source timing.")}
            </p>
          </div>

          <nav
            aria-label={tx("Demo scenarios")}
            className="mt-4 flex flex-wrap gap-2 border-t pt-4"
          >
            <Button
              type="button"
              size="sm"
              variant={scenario === "scene_qc" ? "default" : "outline"}
              data-testid="demo-tab-scene"
              onClick={() => selectScenario("scene_qc", S13_DEMO_FIXTURES.scene.pictureEvent.startMs)}
            >
              <Eye className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {tx("1. Scene & Object QC")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={scenario === "chime_timing" ? "default" : "outline"}
              data-testid="demo-tab-timing"
              onClick={() => selectScenario("chime_timing", S13_DEMO_FIXTURES.timing.lockedTake.startMs)}
            >
              <Volume2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {tx("2. Dialogue & Chime Protection")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={scenario === "final_gate" ? "default" : "outline"}
              data-testid="demo-tab-final"
              onClick={() => selectScenario("final_gate", S13_DEMO_FIXTURES.finalSummary.blockStartMs)}
            >
              <ShieldCheck className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {tx("3. Final Delivery Gate")}
            </Button>
          </nav>
        </section>

        {scenario === "scene_qc" && (
          <div className="grid gap-4 md:grid-cols-2" data-testid="demo-panel-scene">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Eye className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  {tx("Movement & Protected Speech Window")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="rounded-lg border bg-slate-50 p-3 space-y-1">
                  <p className="text-xs font-semibold text-slate-600">
                    {tx("Interaction")}
                    {tx(" · during speech")}
                  </p>
                  <p className="text-base font-semibold text-slate-950">
                    {tx("Two people turn toward each other.")}
                  </p>
                  <p className="text-xs text-slate-700">
                    {tx("Frame evidence · {{score}} of 3", {
                      score: S13_DEMO_FIXTURES.scene.movement.evidenceScore,
                    })}
                    {" — "}
                    {tx("The movement also holds with an earlier start.")}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => seekSimulated(S13_DEMO_FIXTURES.scene.movement.beforeMs)}
                  >
                    <Play className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    {tx("Before {{t}}", { t: "7.333 s" })}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => seekSimulated(S13_DEMO_FIXTURES.scene.movement.afterMs)}
                  >
                    <Play className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    {tx("After {{t}}", { t: "8.000 s" })}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => seekSimulated(S13_DEMO_FIXTURES.scene.protectedSpeech.startMs)}
                  >
                    {tx("Protected speech 7.000 s – 10.000 s")}
                  </Button>
                </div>

                <button
                  type="button"
                  onClick={() => seekSimulated(S13_DEMO_FIXTURES.scene.movement.possibleStartMs)}
                  className="w-full rounded-lg border border-blue-200 bg-blue-50 p-3 text-left text-xs font-medium text-blue-950 hover:bg-blue-100"
                >
                  {tx("Possible start {{t}} · {{n}} of {{max}} characters", {
                    t: "10.000 s",
                    n: S13_DEMO_FIXTURES.scene.movement.charCount,
                    max: S13_DEMO_FIXTURES.scene.movement.maxChars,
                  })}
                </button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  {tx("Anti-Hallucination Object Verification (QC 2)")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-1.5">
                  <p className="text-xs font-semibold text-amber-900">
                    {tx("Possible object movement")}
                    {tx(" · during speech")}
                  </p>
                  <p className="text-base font-semibold text-slate-950">
                    {tx("Check whether an object changes hands.")}
                  </p>
                  <p className="text-xs text-amber-900">
                    {tx("Tracking paused briefly. Check that the object stays the same.")}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2" data-testid="demo-object-qc-buttons">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => seekSimulated(S13_DEMO_FIXTURES.scene.objectQc.beforeMs)}
                  >
                    {tx("Before {{t}}", { t: "7.167 s" })}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => seekSimulated(S13_DEMO_FIXTURES.scene.objectQc.focusMs)}
                  >
                    {tx("Key frame {{t}}", { t: "7.667 s" })}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => seekSimulated(S13_DEMO_FIXTURES.scene.objectQc.afterMs)}
                  >
                    {tx("After {{t}}", { t: "8.167 s" })}
                  </Button>
                </div>

                <p className="text-xs text-slate-600">
                  {tx("Guardrail: NarrateCue never infers ownership, drinking, emotion, or identity from object motion. Human review is always required.")}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {scenario === "chime_timing" && (
          <Card data-testid="demo-panel-timing">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="h-4 w-4 text-blue-600" aria-hidden="true" />
                {tx("Half-Open Millisecond Protection: Speech + Narrative Chime")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p className="text-slate-700">
                {tx("The narrative chime after dialogue is protected in half-open millisecond intervals so audio description never talks over story sound cues.")}
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => seekSimulated(S13_DEMO_FIXTURES.timing.protectedSpeech.startMs)}
                  className="rounded-lg border bg-slate-50 p-3 text-left hover:bg-slate-100"
                >
                  <span className="block text-xs font-semibold text-slate-500">{tx("Script dialogue")}</span>
                  <span className="font-mono text-sm font-bold">841.000 s – 842.400 s</span>
                </button>
                <button
                  type="button"
                  onClick={() => seekSimulated(S13_DEMO_FIXTURES.timing.protectedChime.startMs)}
                  className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-left hover:bg-amber-100"
                >
                  <span className="block text-xs font-semibold text-amber-800">{tx("Protected chime sound")}</span>
                  <span className="font-mono text-sm font-bold text-amber-950">842.400 s – 843.000 s</span>
                </button>
                <button
                  type="button"
                  onClick={() => seekSimulated(S13_DEMO_FIXTURES.timing.lockedTake.startMs)}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-left hover:bg-emerald-100"
                >
                  <span className="block text-xs font-semibold text-emerald-800">{tx("Earliest safe take start")}</span>
                  <span className="font-mono text-sm font-bold text-emerald-950">843.000 s (2.650 s)</span>
                </button>
              </div>
              <p className="text-xs text-slate-600">
                {tx("Approved takes are never overwritten or silently truncated to squeeze into a shorter pause.")}
              </p>
            </CardContent>
          </Card>
        )}

        {scenario === "final_gate" && (
          <Card data-testid="demo-panel-final">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Lock className="h-4 w-4 text-slate-800" aria-hidden="true" />
                {tx("Final Export Readiness Summary (v1.0 Contract)")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{tx("Script text check")}</span>
                  </div>
                  <p className="mt-1 font-semibold text-emerald-950">{tx("Passed (1 line)")}</p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-red-800">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    <span>{tx("Audio master check")}</span>
                  </div>
                  <p className="mt-1 font-semibold text-red-950">{tx("Blocked · 1 line not locked")}</p>
                </div>
                <div className="rounded-lg border bg-slate-100 p-3">
                  <span className="block text-xs font-semibold text-slate-600">{tx("Delivery authority")}</span>
                  <p className="mt-1 font-semibold text-slate-900">{tx("Hold · server approval required")}</p>
                </div>
              </div>

              <ul className="divide-y rounded-lg border bg-white">
                <li className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div>
                    <span className="inline-block rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                      {tx("Block")}
                    </span>
                    <span className="ml-2 font-medium text-slate-900">
                      {tx("Line 1 take is not locked yet (1.200 s).")}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => seekSimulated(S13_DEMO_FIXTURES.finalSummary.blockStartMs)}
                  >
                    {tx("Jump to 1.200 s")}
                  </Button>
                </li>
                <li className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div>
                    <span className="inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                      {tx("Warning")}
                    </span>
                    <span className="ml-2 font-medium text-slate-900">
                      {tx("Project title card has not been read yet (project-wide note, no seek target).")}
                    </span>
                  </div>
                </li>
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}
