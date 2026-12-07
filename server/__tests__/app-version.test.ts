import fs from "fs";
import os from "os";
import path from "path";
import { appBuild, appVersion, fingerprint, setAppVersionFrom } from "../services/app-version";

describe("build version (for the 'new version available' notice)", () => {
  it("changes exactly when the built page changes", () => {
    expect(fingerprint("<script src=/assets/a1.js>")).toBe(fingerprint("<script src=/assets/a1.js>"));
    expect(fingerprint("<script src=/assets/a1.js>")).not.toBe(fingerprint("<script src=/assets/b2.js>"));
    expect(fingerprint("x")).toMatch(/^[0-9a-f]{12}$/);
  });

  it("reads the built page, and falls back to 'dev' without one", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiad-ver-"));
    const f = path.join(dir, "index.html");
    fs.writeFileSync(f, "<html>build 1</html>");
    setAppVersionFrom(f);
    expect(appVersion()).toBe(fingerprint("<html>build 1</html>"));
    setAppVersionFrom(path.join(dir, "missing.html"));
    expect(appVersion()).toBe("dev");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("names the release from the image's build number and code, or none outside a release", () => {
    delete process.env.APP_BUILD_NUMBER; delete process.env.APP_BUILD_SHA;
    expect(appBuild()).toBeNull();
    process.env.APP_BUILD_NUMBER = "143"; process.env.APP_BUILD_SHA = "980ca24";
    expect(appBuild()).toEqual({ number: "143", sha: "980ca24" });
    delete process.env.APP_BUILD_NUMBER; delete process.env.APP_BUILD_SHA;
  });
});
