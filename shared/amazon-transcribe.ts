/**
 * Turns an Amazon Transcribe result (word by word, with times and speakers)
 * into transcript lines for the script. Pure function: no I/O.
 *
 * Why lines are split where they are: every gap between two lines can become
 * an audio-description slot, so a line must never run across a real pause.
 * A new line starts when the speaker changes, after a pause, or after a
 * sentence ends with a short breath; a very long run is broken at punctuation.
 * The words themselves are never changed.
 */
import type { TranscriptLine } from "./script";

/** Line-splitting rules, in milliseconds. */
export const TRANSCRIPT_SPLIT = {
  /** Any silence at least this long ends the line. */
  PAUSE_MS: 1000,
  /** After . ? ! a shorter breath is enough. */
  SENTENCE_PAUSE_MS: 300,
  /** A line longer than this is broken at the next punctuation mark. */
  LONG_LINE_MS: 10000,
} as const;

interface Alternative {
  content?: string;
  confidence?: string | number;
}
interface Item {
  type?: string; // "pronunciation" | "punctuation"
  start_time?: string;
  end_time?: string;
  speaker_label?: string;
  alternatives?: Alternative[];
}
export interface AmazonTranscribeResult {
  results?: {
    items?: Item[];
    language_code?: string;
  };
}

const toMs = (s: string | undefined): number | null => {
  const n = Number(s);
  return s !== undefined && Number.isFinite(n) ? Math.round(n * 1000) : null;
};

/** "spk_0" -> "SPEAKER_1" (the app's speaker names start at 1). */
export function speakerName(label: string | undefined): string | undefined {
  const m = /^spk_(\d+)$/.exec(label ?? "");
  return m ? `SPEAKER_${Number(m[1]) + 1}` : undefined;
}

interface Building {
  startMs: number;
  endMs: number;
  text: string;
  speaker?: string;
  confidences: number[];
  endsSentence: boolean;
  endsClause: boolean;
}

function finish(b: Building): TranscriptLine {
  const confidence = b.confidences.length
    ? Math.round((b.confidences.reduce((a, c) => a + c, 0) / b.confidences.length) * 100) / 100
    : null;
  return {
    start: b.startMs / 1000,
    end: b.endMs / 1000,
    text: b.text,
    ...(b.speaker ? { speaker: b.speaker } : {}),
    confidence,
  };
}

export function linesFromAmazonTranscribe(result: AmazonTranscribeResult): TranscriptLine[] {
  const items = result.results?.items ?? [];
  const lines: TranscriptLine[] = [];
  let cur: Building | null = null;

  for (const item of items) {
    const content = item.alternatives?.[0]?.content ?? "";
    if (item.type === "punctuation") {
      if (cur && content) {
        cur.text += content; // attaches to the word before it, no space
        cur.endsSentence = /[.?!]/.test(content);
        cur.endsClause = cur.endsSentence || /[,;:]/.test(content);
      }
      continue;
    }
    const startMs = toMs(item.start_time);
    const endMs = toMs(item.end_time);
    if (startMs === null || endMs === null || !content) continue;
    const speaker = speakerName(item.speaker_label);
    const conf = Number(item.alternatives?.[0]?.confidence);

    if (cur) {
      const pause = startMs - cur.endMs;
      const split =
        (speaker !== undefined && speaker !== cur.speaker) ||
        pause >= TRANSCRIPT_SPLIT.PAUSE_MS ||
        (cur.endsSentence && pause >= TRANSCRIPT_SPLIT.SENTENCE_PAUSE_MS) ||
        (cur.endsClause && cur.endMs - cur.startMs >= TRANSCRIPT_SPLIT.LONG_LINE_MS);
      if (split) {
        lines.push(finish(cur));
        cur = null;
      }
    }
    if (!cur) {
      cur = { startMs, endMs, text: content, speaker, confidences: [], endsSentence: false, endsClause: false };
    } else {
      cur.text += " " + content;
      cur.endMs = Math.max(cur.endMs, endMs);
    }
    cur.endsSentence = false;
    cur.endsClause = false;
    if (Number.isFinite(conf)) cur.confidences.push(Math.min(1, Math.max(0, conf)));
  }
  if (cur) lines.push(finish(cur));
  return lines;
}
