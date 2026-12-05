import fs from "fs";
import os from "os";
import path from "path";
import { appVersion, fingerprint, setAppVersionFrom } from "../services/app-version";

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
});
