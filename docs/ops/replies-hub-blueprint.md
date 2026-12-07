# Blueprint: a "Claude replies" hub page for any project

Give this file to Claude in another project and say: "Build my replies hub
from this blueprint." It describes the page NarrateCue uses (Dec 7, 2026).
It holds no project data; each project fills in its own.

## What it is

One private artifact page per project where Claude puts long replies, the
roadmap and the owner's choices, so chat stays short. The owner reads it on a
phone. Later (roadmap "Dev hub"), one hub page can link every project's page.

## Rules for the page

- **Private** (owner only). No secrets, client names, rates or people's names.
- **Phone first:** one column, max 640 px wide, tap targets at least 44 px,
  light and dark themes.
- **At most 5 folding boxes.** Inside a box, tab buttons switch views. The
  newest reply's box opens by itself.
- **Plain words.** Prices in words ("free", "about $5"), never a bare "$0"
  next to a step (it reads like a score).
- **Evidence:** say what was run and what wasn't. Simulated numbers say
  SIMULATED; projections say projected.
- Trivia goes last, one line.

## The 5 boxes

1. **👉 Today's reply:** tabs Latest, plus the last few replies. Each reply
   starts with the 5-line report: what changed · cost · what's next ·
   what needs the owner's call · risk.
2. **🗺️ Roadmap & where we stand:** tabs Roadmap, League table (optional),
   Bird's-eye, Projects.
3. **✅ Your list:** tabs To do (tick boxes, saved), Done, This page.
4. **📈 Business & market** (or the project's own topic): tabs as needed.
5. **💡 Ideas:** tabs Inspiration, Expansions, Notebook.

## Saved data (the page's database)

Each collection is readable and writable by the owner only.

| Collection | One document per | Fields |
|---|---|---|
| `roadmap` | roadmap item | `order` (number), `state` (`next`, `queued`, `waiting`, `contract`, `later`, `done`), `title`, `text`, `size`, `cost`, `update` (release number, when done), `go` (date the owner pressed Go now), `league` (optional: `cat`, `up`, `risk`, `why`; the page shows "Do it now: +N pt, rank X → Y" and "If it waits: −N pt", projected from the latest league snapshot) |
| `roadmapmeta/latest` | one document | `lastUpdate`, `lastTitle`, `lastDate`, `building` |
| `todos` | to-do item | `done` (true/false), `at` |
| `ideas` | idea | `kind` (`inspiration`, `expansion`, `mine`), `from`, `title`, `text`, `date`, `created`, `status` (`new`, `liked`, `exploring`, `built`, `parked`, `no`), `reply`, `projects` (list), `roadmap` (`requested`, `added`), `when` (`now`, `next`) |
| `standings` | league snapshot | optional; scores are estimates |

Create a document before the page updates it (updates fail on a missing
document).

## Buttons and what they do

- **▶️ Go now** (roadmap): saves `go`, sends the item to Claude as a page
  comment ("Owner says GO NOW on …"). It's the owner's go to start building.
  If sending isn't available, the page asks the owner to say "go" in the chat.
- **📌 Make this a roadmap item** (notebook): saves `roadmap: requested` and
  sends the idea to Claude.
- **🔍 Explore / ⚡ Do it now / ⏭️ Next on the roadmap** (expansions): save the
  status or `when`, and send the idea to Claude.
- **Tick boxes** (to do): save `done`.

Every button shows what happened in a status line ("Saved ✓", "Sent ✓",
"Couldn't save. Please try again.").

## Claude's routine

- After each merged change: mark the roadmap item `done` with its release
  number, update `roadmapmeta/latest`, move the next item to `next`, and put
  the new reply first in box 1.
- Edit the page with small edits; re-read the live page before a full
  republish so the owner's changes aren't lost.
- In chat, only: the next step for the owner (1–2 lines), an urgent warning
  if any, and a link to the page.

## Lines to add to the other project's CLAUDE.md

```
- Long replies go on the private artifact page "Claude replies" (built from
  docs/ops/replies-hub-blueprint.md of NarrateCue). Chat holds only the next
  step, an urgent warning, and the page link.
- After each merge, update the page's roadmap (collections `roadmap` and
  `roadmapmeta/latest`). "Go now" on the page is the owner's go.
```
