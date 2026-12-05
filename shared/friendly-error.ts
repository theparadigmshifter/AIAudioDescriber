/**
 * Turns technical error text into a sentence a writer can act on.
 *
 * The original text is never lost: callers keep it for the browser console
 * (and the server already logs it). Only what is shown on screen changes.
 * Messages the app wrote itself in plain language pass through unchanged.
 */

const RULES: Array<{ test: RegExp; say: string }> = [
  {
    test: /could not load credentials|credentials? (?:from any providers|missing|not found)|InvalidAccessKeyId|SignatureDoesNotMatch|ExpiredToken|AccessDenied|Failed to generate file URL/i,
    say: "The app couldn't reach its media storage. Try again in a minute. If it keeps happening, tell the owner.",
  },
  {
    test: /connection error|ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|fetch failed|network ?error|failed to fetch|socket hang up/i,
    say: "Couldn't reach the service. Check your internet connection and try again in a minute. If it keeps happening, tell the owner.",
  },
  {
    test: /timed? ?out|ETIMEDOUT|\b504\b|gateway time-?out/i,
    say: "That took too long and was stopped. Try again; shorter jobs usually go through.",
  },
  {
    test: /\b429\b|rate.?limit|too many requests|overloaded|\b529\b/i,
    say: "The AI service is busy right now. Wait a minute and try again.",
  },
  {
    test: /\b401\b|unauthori[sz]ed|not signed in|session expired/i,
    say: "Your sign-in has expired. Reload the page and sign in again.",
  },
  {
    test: /\b50[023]\b|internal server error|bad gateway|service unavailable/i,
    say: "Something went wrong on our side. Try again in a minute. If it keeps happening, tell the owner.",
  },
  {
    test: /insufficient_quota|billing|quota exceeded/i,
    say: "The AI service account has run out of credit. Tell the owner.",
  },
];

/** Looks like a stack trace, a code path or JSON rather than a sentence. */
function looksTechnical(text: string): boolean {
  return (
    /\n\s+at\s|\{\s*"|\b(?:undefined|null) is not|cannot read propert|TypeError|ReferenceError|SyntaxError|Unexpected token/i.test(text) ||
    text.length > 300
  );
}

export const GENERIC_ERROR = "Something went wrong. Try again. If it keeps happening, tell the owner.";

/** A plain-language version of an error, for showing on screen. */
export function friendlyError(error: unknown, fallback = GENERIC_ERROR): string {
  const raw =
    error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const text = raw.trim();
  if (!text) return fallback;
  for (const rule of RULES) if (rule.test.test(text)) return rule.say;
  if (looksTechnical(text)) return fallback;
  return text;
}
