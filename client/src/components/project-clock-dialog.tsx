/**
 * "Timecode and frame rate": the timecode on the video's first frame and its
 * frame rate. Display and export only; setting it never moves a line.
 */
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { friendlyError } from "@shared/friendly-error";
import { FRAME_RATES, parseTimecodeEntry, type FrameRateId } from "@shared/timecode";
import { t as tx } from "@/i18n";

/** The frame rates as a person sees them, in their language. */
export function frameRateLabel(id: string): string {
  const labels: Record<FrameRateId, string> = {
    "23.976": tx("23.976 (also called 23.98)"),
    "24": "24",
    "25": "25",
    "29.97": tx("29.97 non-drop"),
    "29.97df": tx("29.97 drop-frame"),
    "30": "30",
    "50": "50",
    "59.94": tx("59.94 non-drop"),
    "59.94df": tx("59.94 drop-frame"),
    "60": "60",
  };
  return labels[id as FrameRateId] ?? id;
}

/** A frame-rate list; "" means none chosen. */
export function FrameRateSelect({ value, onChange, emptyLabel, id, disabled }: {
  value: string; onChange: (v: string) => void; emptyLabel: string; id?: string; disabled?: boolean;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      className="h-9 rounded-md border border-input bg-background px-2 text-sm"
    >
      <option value="">{emptyLabel}</option>
      {FRAME_RATES.map((r) => <option key={r.id} value={r.id}>{frameRateLabel(r.id)}</option>)}
    </select>
  );
}

export interface ClockInfo {
  startTimecode?: string | null;
  frameRate?: string | null;
  timecodeSource?: string | null;
}

export function ProjectClockDialog({ fileId, filename, clock, open, onOpenChange }: {
  fileId: number; filename?: string; clock: ClockInfo; open: boolean; onOpenChange: (o: boolean) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [rate, setRate] = useState(clock.frameRate ?? "");
  const [tc, setTc] = useState(clock.startTimecode ?? "");
  useEffect(() => {
    if (open) { setRate(clock.frameRate ?? ""); setTc(clock.startTimecode ?? ""); }
  }, [open, clock.frameRate, clock.startTimecode]);

  // Checked as the person types, with the same rules as the server.
  const check = tc.trim() && rate ? parseTimecodeEntry(tc, rate) : null;
  const problem = !rate ? tx("Choose the video's frame rate.") : check && !check.ok ? check.error : null;

  const save = useMutation({
    mutationFn: async () => (await apiRequest("PATCH", `/api/files/${fileId}/timecode`, { startTimecode: tc.trim(), frameRate: rate })).json(),
    onSuccess: (out: ClockInfo) => {
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
      queryClient.invalidateQueries({ queryKey: [`/api/files/${fileId}`] });
      toast({ title: tx("Timecode saved"), description: tx("The video starts at {{tc}}. No line moved.", { tc: out.startTimecode ?? "00:00:00:00" }) });
      onOpenChange(false);
    },
    onError: (e) => toast({ title: tx("Could not save the timecode"), description: friendlyError(e), variant: "destructive" }),
  });

  const fromFile = clock.timecodeSource === "file";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{tx("Timecode and frame rate")}</DialogTitle>
          <DialogDescription>
            {filename ? `${filename}. ` : ""}
            {tx("The timecode on the video's first frame, as your editing tool shows it. The editor and exports use it; no line moves.")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm" htmlFor="clock-rate">
            <span className="mb-1 block font-medium">{tx("Frame rate")}</span>
            <FrameRateSelect id="clock-rate" value={rate} onChange={setRate} emptyLabel={tx("Choose…")} />
          </label>
          <label className="block text-sm" htmlFor="clock-tc">
            <span className="mb-1 block font-medium">{tx("Start timecode")}</span>
            <Input
              id="clock-tc"
              value={tc}
              onChange={(e) => setTc(e.target.value)}
              onBlur={() => { if (check?.ok) setTc(check.text); }}
              placeholder="00:00:00:00"
              className="w-40 font-mono"
              aria-invalid={!!(check && !check.ok)}
              aria-describedby="clock-help"
            />
          </label>
          <p id="clock-help" className={`text-xs ${problem && tc.trim() ? "text-red-700" : "text-gray-500"}`} role={problem && tc.trim() ? "alert" : undefined}>
            {problem && (tc.trim() || !rate) ? problem : tx("Type hh:mm:ss:ff, or just the digits (1000 is 00:00:10:00). Empty means 00:00:00:00.")}
          </p>
          {fromFile && <p className="text-xs text-gray-500">{tx("Read from the video file. Change it if your edit uses a different one.")}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tx("Cancel")}</Button>
          <Button onClick={() => save.mutate()} disabled={!!problem || save.isPending}>{tx("Save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
