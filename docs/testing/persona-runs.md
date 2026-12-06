# Persona runs: how to run them

Plan and decisions: docs/roadmap.md, "Persona beta tests". Owner's decisions
(Dec 6, 2026): Claude helper agents run the personas; first three are the
AD writer, the indie YouTuber and the blind user; **runs happen only when the
owner asks** (no automatic run per PR). Persona agents are a cheap first
filter, never a replacement for real testers.

## What it touches
Only a local copy of the app in the session container: in-memory storage,
demo clips made with ffmpeg, the stand-in AI and silent voices (as in the
browser check). No testers' data, no S3, no production database, no paid AI,
no ElevenLabs.

## Running one persona
1. Start a fresh session (one per persona):
   `node e2e/persona-session.cjs` (laptop) or `node e2e/persona-session.cjs --phone`,
   in the background; wait for `e2e-output/persona/session.json`.
2. Give a helper agent the persona card (docs/testing/personas/*.md), this
   file and the drive tool's help (`node e2e/persona-drive.cjs`). The agent
   stays in character and uses only the steps its card allows.
3. The agent writes its findings to `e2e-output/persona/<persona>-findings.md`
   in the format below, then the session is stopped.
4. Claude reproduces every finding (same steps) before it reaches the owner.
   Findings that don't reproduce are dropped, with a count.
5. The confirmed findings go in a short report artifact for the owner, who
   decides what gets fixed.

## Finding format (every finding needs evidence)
```
### F<n>: <one-line summary>
- Severity: blocker (can't finish the task) | major (finishes, with real trouble) | minor | idea
- Where: <page>, step <n> (screenshot e2e-output/persona/step-<n>.png, or the announced text)
- What I did, what I expected, what happened:
- Rule it breaks: WCAG 2.2 <criterion> | Netflix AD guide v2.5 <section> | CLAUDE.md rule | none (preference)
```
A finding with no evidence, or "I felt frustrated" with nothing concrete,
is not a finding.

## Limits to keep in mind
- Agents behave less like people than they seem; use runs to find what to
  ask real testers, not to sign off.
- The blind-user agent reads the accessibility tree, which is close to,
  but not the same as, what NVDA or VoiceOver say. Real screen-reader users
  stay essential (invitation: docs/testing/blind-tester-invitation.md).
- The stand-in AI writes canned descriptions, so judgments of description
  quality in these runs are about the app, not the writing.
