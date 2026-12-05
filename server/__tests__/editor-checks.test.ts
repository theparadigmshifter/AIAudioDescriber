jest.mock("openai");
jest.mock("@anthropic-ai/sdk");

import express from "express";
import type { AddressInfo } from "net";
import { editorChecks } from "../services/ad-validation";
import { findRepeatedPhrase, findSubjectiveWords } from "../services/language-checks";
import { netflixADRouter } from "../routes/netflix-ad";
import { createWorkflowRoutes } from "../routes/workflow";
import { storage } from "../storage";
import { getOrCreateScript } from "../services/script-store";

describe("word checks", () => {
  test("subjective words: whole words only", () => {
    expect(findSubjectiveWords("A lawful, smugly tidy office.")).toEqual([]);
    expect(findSubjectiveWords("A beautiful, awful hat.")).toEqual(["beautiful", "awful"]);
  });
  test("repeated dialogue: four words in a row, whole words", () => {
    expect(findRepeatedPhrase("He waits at the door.", ["Wait at the door!"])).toBeNull();
    expect(findRepeatedPhrase("She says I am the danger.", ["I am the danger!"])).toBe("i am the danger");
  });
});

describe("editorChecks", () => {
  test("leaves out timing and present tense (the Netflix check covers them)", () => {
    const rules = editorChecks("She walked to a very very very long door that goes on and on.", 1).map((c) => c.rule);
    expect(rules).not.toContain("Gap Duration Compliance");
    expect(rules).not.toContain("Present Tense Usage");
  });
  test("strong language: a note for general, an error for children", () => {
    expect(editorChecks("A sign reads: Hell's Kitchen.", 4)).toContainEqual(expect.objectContaining({ rule: "Strong Language", type: "info" }));
    expect(editorChecks("A sign reads: Hell's Kitchen.", 4, { audience: "children" })).toContainEqual(expect.objectContaining({ rule: "Strong Language", type: "error" }));
  });
  test("subjective wording and repeated dialogue are warnings, not errors", () => {
    const c = editorChecks("A beautiful room. I am the danger.", 4, { dialogue: ["I am the danger!"] });
    expect(c.filter((x) => x.type === "error")).toEqual([]);
    expect(c.map((x) => x.rule)).toEqual(expect.arrayContaining(["Objective Description Language", "Dialogue Duplication Check"]));
  });
});

describe("routes", () => {
  let base = "";
  let server: ReturnType<express.Express["listen"]>;
  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use("/api", createWorkflowRoutes(storage));
    app.use("/api", netflixADRouter);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => server.close());

  const post = (path: string, body: unknown, method = "POST") =>
    fetch(base + path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  test("audience switch: validates input and saves", async () => {
    expect((await post("/files/1/audience", { audience: "teens" }, "PUT")).status).toBe(400);
    expect((await post("/files/99999/audience", { audience: "children" }, "PUT")).status).toBe(404);
    const r = await post("/files/1/audience", { audience: "children" }, "PUT");
    expect(await r.json()).toEqual({ success: true, audience: "children" });
    expect((await storage.getFile(1))!.audience).toBe("children");
  });

  test("validate: children's content turns strong language into an error and caps the score", async () => {
    const slot = (await getOrCreateScript(1))!.find((r) => r.type === "ad")!;
    await post("/files/1/audience", { audience: "children" }, "PUT");
    const kids = await (await post("/netflix-ad/validate", { description: "A sign reads: Hell's Kitchen.", duration: 4, fileId: 1, segmentId: slot.id })).json();
    expect(kids.validation.audience).toBe("children");
    expect(kids.validation.recommendations).toContainEqual(expect.objectContaining({ type: "error", message: expect.stringContaining("strong language") }));
    expect(kids.validation.overall.isNetflixCompliant).toBe(false);

    await post("/files/1/audience", { audience: "general" }, "PUT");
    const general = await (await post("/netflix-ad/validate", { description: "A sign reads: Hell's Kitchen.", duration: 4, fileId: 1, segmentId: slot.id })).json();
    expect(general.validation.overall.isNetflixCompliant).toBe(true);
  });

  test("validate still works without a file (old callers)", async () => {
    const r = await (await post("/netflix-ad/validate", { description: "She runs.", duration: 3 })).json();
    expect(r.validation.audience).toBe("general");
  });
});
