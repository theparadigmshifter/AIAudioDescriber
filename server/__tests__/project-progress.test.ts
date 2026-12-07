/** Library progress (owner, Dec 7, 2026): share of descriptions approved; 100% and Done only after Finalize. */
import { projectProgress } from "@shared/project-progress";

const ad = (reviewStatus: string, description = "A line.") => ({ type: "ad", description, reviewStatus });

describe("project progress", () => {
  test("no descriptions yet", () => {
    expect(projectProgress([{ type: "dialogue", description: "", reviewStatus: "draft" }], false).stage).toBe("no_descriptions");
  });
  test("share of descriptions approved or locked; empty slots don't count", () => {
    const p = projectProgress([ad("approved"), ad("locked"), ad("draft"), ad("needs_review"), ad("draft", "  ")], false);
    expect(p).toMatchObject({ stage: "in_progress", descriptions: 4, approved: 2, percent: 50, finalized: false });
  });
  test("all approved is 99% until Finalize, then 100% and done", () => {
    const rows = [ad("approved"), ad("locked")];
    expect(projectProgress(rows, false)).toMatchObject({ stage: "ready_to_finalize", percent: 99 });
    expect(projectProgress(rows, true)).toMatchObject({ stage: "done", percent: 100, finalized: true });
  });
});
