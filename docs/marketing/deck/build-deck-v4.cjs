// NarrateCue deck v4 (Dec 5, 2026): internal proposal framing; sold under our name, finished in house; no licensing or staffing terms (those go in a separate conversation).
// Generic: no partner name or logo. Built with pptxgenjs.
const path = require("path");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const lu = require("react-icons/lu");
const { applyTheme } = require("/root/.claude/skills/synced/aa36001d-fe38-4498-883b-df0fb9acd3b7_6d367671-bd13-4c55-8006-8fbc9b11737d/pptx/scripts/apply_theme.js");

const OUT = process.argv[2] || "narratecue-partner-deck-v4.pptx";
const NOTES = ["Less than five months. On April twenty-sixth, twenty twenty-seven, the first A.D.A. Title Two deadline for web video arrives. If you already deliver captions, you're closer than you think. NarrateCue turns those files into approved audio description scripts, with your writers in control. Start now... before the deadline starts for you.", "Picture a training clip. You hear, “Now click here.” Then, “You're done.” Which button? In the gap, you hear, “She selects the blue Save button.” That's audio description. A short line gives blind and low-vision viewers the visual detail they need to follow the action.", "Upload the video and import S.R.T. captions or a Premiere text transcript. NarrateCue can also transcribe the video and label the speakers. Name the cast from pictures in the video. Then, when your writer asks for a draft, the A.I. looks at frames around the gap and writes a line to fit, following the Netflix audio description style guide.", "Under the D.O.J. rule, state and local governments serving fifty thousand people or more must make web video accessible by April twenty-sixth, twenty twenty-seven. Smaller ones have until April twenty-sixth, twenty twenty-eight. W-cag two point one, level double A, calls for audio description on prerecorded video. Covered network affiliates must air eighty-seven and a half hours of described programming per quarter. On January first, twenty twenty-seven, F.C.C. rules reach ten more T.V. markets.", "Take a training clip with a Save button. Your writer sees how much time the line has and whether it fits. If “She selects the blue Save button” runs long, try “She clicks Save.” Listen with a moment of the scene before and after. You can also try a faster take, a slower take, or another voice. If a word sounds wrong, fix it in the pronunciation list. That changes what you hear and keeps the written script intact.", "Today you can export the approved script, timed text, and caption files. Your team handles recording and mixing. Coming soon are finished mixed audio and video at broadcast loudness, Web V.T.T. description tracks, ratings that teach the voice each writer's taste, and script translation in Latin American Spanish with a U.S. Spanish option.", "Your reviewers stay in control. Review works like a translation tool. Every line has a status, Draft, Needs Review, Approved, or Locked, and its own comments. A person has to approve every line before it ships. Locking a line saves the exact take for the upcoming final render. Today, your finishing team gets the approved script and timing.", "Offer audio description under your brand or say it's powered by NarrateCue. The software price we'd test is two to four dollars per source minute. That's a minute of the original video. That covers drafting, timing checks, voice previews, and exports. Your team handles human review, recording, and mixing.", "Pick three short English clips. Aim for twenty to thirty minutes total across a public information explainer, a training video, and a scene packed with dialogue. In week one, name a reviewer, clear the clips, agree on a checklist, and time your current process. Week two, use NarrateCue and hand off the script and timed text. Week three, review the results, ideally with a blind or low-vision listener, and decide.", "Aim for twenty percent less hands-on time per source minute, from intake to approved script. Keep the same quality bar. Can a blind or low-vision reviewer follow the key visual events? How does the full cost compare with your current process once you include finishing?", "Name an owner for each risk, including editorial accuracy, media rights, file handling, and delivery. Start with rights-cleared clips. Before uploading, agree on who can access the files, which A.I. providers are involved, and how long files are kept and when they're deleted. If anything stalls, use the exports to keep work moving.", "Approve a three-week pilot. Name a pilot owner and an editorial reviewer. Set a kickoff date and book the results review. Use your team's timing, the full cost, and listener feedback to decide. And make that call while there's still time... before April."];
const LOGO = path.join(__dirname, "logo-mark.png"), LOGO_DARK = path.join(__dirname, "logo-mark-dark.png");

const HEX = {
  ink: "0E2A33", text: "1F2A30", white: "FFFFFF", mist: "F2F8F9",
  orange: "C4441B", blue: "007AA6", green: "5E9A1E", gold: "F4AF14", sky: "23BDE0", ember: "E95824",
};
const THEME = {
  name: "NarrateCue",
  headFontFace: "Calibri",
  bodyFontFace: "Calibri",
  colors: {
    dk1: HEX.text, lt1: HEX.white, dk2: HEX.ink, lt2: HEX.mist,
    accent1: HEX.orange, accent2: HEX.blue, accent3: HEX.green, accent4: HEX.gold,
    accent5: HEX.sky, accent6: HEX.ember, hlink: HEX.blue, folHlink: "6B4E9B",
  },
};

async function icon(name, color, size = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(lu[name], { color: "#" + color, size: String(size) }));
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + png.toString("base64");
}

(async () => {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5
  pres.title = "NarrateCue: adding audio description to our services";
  pres.author = "NarrateCue";
  pres.company = "NarrateCue";
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;
  // Keep every slide, to attach its narration at the end.
  const allSlides = [];
  const addSlide0 = pres.addSlide.bind(pres);
  pres.addSlide = (o) => { const sl = addSlide0(o); allSlides.push(sl); return sl; };

  // ---------- Layouts ----------
  pres.defineSlideMaster({
    title: "DARK",
    background: { color: C.text2 },
    objects: [
      { image: { x: 0.7, y: 0.6, w: 0.8, h: 0.8, path: LOGO_DARK } },
      { text: { text: "NarrateCue", options: { x: 1.65, y: 0.6, w: 4, h: 0.8, fontSize: 24, bold: true, color: C.background1, valign: "middle", margin: 0 } } },
      { placeholder: { options: { name: "title", type: "title", x: 0.7, y: 1.5, w: 6.6, h: 2.4, fontSize: 40, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.7, y: 4.1, w: 6.6, h: 1.4, fontSize: 18, color: C.background2, valign: "top", align: "left", margin: 0 }, text: "" } },
    ],
  });
  pres.defineSlideMaster({
    title: "CONTENT",
    background: { color: C.background1 },
    margin: [0.5, 0.6, 0.6, 0.6],
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.4, w: 12.1, h: 0.8, fontSize: 36, bold: true, color: C.text2, valign: "middle", align: "left", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.6, y: 1.2, w: 12.1, h: 0.6, fontSize: 18, color: C.accent2, valign: "top", align: "left", margin: 0 }, text: "" } },
      { image: { x: 0.6, y: 6.93, w: 0.32, h: 0.32, path: LOGO } },
      { text: { text: "NarrateCue · Internal proposal", options: { x: 1.0, y: 6.95, w: 6, h: 0.3, fontSize: 10, color: C.text1, margin: 0 } } },
    ],
    slideNumber: { x: 12.2, y: 6.95, w: 0.5, h: 0.3, fontSize: 10, color: C.text1, align: "right" },
  });

  const T = (s, t, sub) => { s.addText(t, { placeholder: "title" }); if (sub) s.addText(sub, { placeholder: "body" }); };
  const shadow = () => ({ type: "outer", color: "000000", opacity: 0.12, blur: 6, offset: 2, angle: 90 });
  const card = (s, name, x, y, w, h, fill = C.background2) =>
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: name, x, y, w, h, rectRadius: 0.12, fill: { color: fill }, line: { color: fill, width: 0 } });
  const iconDot = async (s, name, ic, x, y, d, bg, fg = HEX.white) => {
    s.addShape(pres.shapes.OVAL, { objectName: name + " circle", x, y, w: d, h: d, fill: { color: bg }, line: { color: bg, width: 0 } });
    const pad = d * 0.24;
    s.addImage({ objectName: name + " icon", data: await icon(ic, fg), x: x + pad, y: y + pad, w: d - 2 * pad, h: d - 2 * pad });
  };
  const text = (s, name, t, o) => s.addText(t, { objectName: name, isTextBox: true, margin: 0, fontSize: 16, color: C.text1, valign: "top", ...o });

  // ---------- Section: Why ----------
  pres.addSection({ title: "Why audio description" });

  // 1. Title: the countdown
  {
    const s = pres.addSlide({ masterName: "DARK", sectionTitle: "Why audio description" });
    T(s, "Our clients’ content needs audio description now",
      "We can start from the captions we already make, and our writers approve every line. The decision today: a three-week pilot.");
    // Price comparison: mixed AD, per finished minute
    text(s, "Price strip heading", "Mixed AD, delivered, per finished minute", { x: 0.7, y: 4.95, w: 6.6, h: 0.35, fontSize: 13, bold: true, color: C.accent5 });
    const prices = [
      ["Traditional AD", "$15–30+", "industry range, human narrator", false],
      ["3Play Media Studio", "$18", "published English studio mix", false],
      ["Us, with NarrateCue", "$12", "proposed · standard mix included", true],
    ];
    prices.forEach(([who, p, sub, ours], k) => {
      const x = 0.7 + k * 2.25, bg = ours ? C.accent1 : C.background1;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: `Price card ${k + 1}`, x, y: 5.35, w: 2.1, h: 1.45, rectRadius: 0.12, fill: { color: bg }, line: { color: bg, width: 0 } });
      text(s, `Price card ${k + 1} who`, who, { x: x + 0.15, y: 5.45, w: 1.8, h: 0.3, fontSize: 12, bold: true, color: ours ? C.background1 : C.text1, align: "center" });
      text(s, `Price card ${k + 1} price`, p, { x: x + 0.1, y: 5.75, w: 1.9, h: 0.6, fontSize: 30, bold: true, color: ours ? C.background1 : C.text2, align: "center", valign: "middle" });
      text(s, `Price card ${k + 1} note`, sub, { x: x + 0.1, y: 6.37, w: 1.9, h: 0.35, fontSize: 10, color: ours ? C.background1 : C.text1, align: "center" });
    });
    const x0 = 7.9, w = 4.8;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: "Countdown card", x: x0, y: 2.5, w, h: 4.3, rectRadius: 0.15, fill: { color: C.background1 }, line: { color: C.background1, width: 0 } });
    text(s, "Countdown number", "142", { x: x0, y: 2.75, w, h: 1.7, fontSize: 110, bold: true, color: C.accent1, align: "center", valign: "middle" });
    text(s, "Countdown unit", "days", { x: x0, y: 4.4, w, h: 0.5, fontSize: 26, bold: true, color: C.text2, align: "center" });
    text(s, "Countdown label", "until April 26, 2027: the first ADA Title II deadline for web video", { x: x0 + 0.4, y: 5.05, w: w - 0.8, h: 0.9, fontSize: 16, color: C.text1, align: "center" });
    text(s, "Countdown date", "Counted from December 5, 2026", { x: x0 + 0.4, y: 6.1, w: w - 0.8, h: 0.4, fontSize: 11, color: C.text1, align: "center", italic: true });
    s.addNotes(NOTES[0] + "\n\nPrices: mixed audio description per finished minute. Traditional human-voiced AD commonly runs fifteen to thirty dollars a minute and more (ACB AD Project; Cooper Hewitt toolkit). 3Play Media publishes eighteen dollars for its studio mix and nine for a pro script with a synthetic voice (3Play price list, checked Dec 5, 2026). Lower-priced options exist: Synchrogen quotes about three to five dollars per finished minute in the US for a human-reviewed script, with mixing quoted separately (to verify before the meeting), and 3Play has AI-only tiers from about a dollar and a quarter. Our twelve dollars includes writer approval and a standard mix, delivered by a team the client already works with. Our prices are suggestions to test in the pilot.\n\nSource: DOJ ADA Title II compliance guide (checked Dec 5, 2026): https://www.ada.gov/resources/small-entity-compliance-guide/");
  }

  // 2. What AD is
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Why audio description" });
    T(s, "Hear what the dialogue leaves out", "A short line in the pause tells blind and low-vision viewers what happens on screen");
    // Timeline: a 20-second scene, four tracks
    const y = 1.95, X0 = 2.55, PX = 0.495; // inches per second
    const at = (sec) => X0 + sec * PX;
    card(s, "Timeline background", 0.6, y, 12.1, 2.62, C.background2);
    const lab = (n, t, yy) => text(s, "Track label " + n, t, { x: 0.85, y: yy, w: 1.6, h: 0.42, fontSize: 13, bold: true, valign: "middle" });
    // Ruler
    for (let t = 0; t <= 20; t += 5) {
      text(s, `Ruler ${t}`, `00:${String(t).padStart(2, "0")}`, { x: at(t) - 0.3, y: y + 0.08, w: 0.6, h: 0.25, fontSize: 9, color: C.text1, align: "center" });
      s.addShape(pres.shapes.LINE, { objectName: `Ruler tick ${t}`, x: at(t), y: y + 0.33, w: 0, h: 2.15, line: { color: "D5E3E6", width: 0.75, dashType: "dash" } });
    }
    // Picture
    lab("picture", "Picture", y + 0.4);
    const shots = [[0, 6.1, "Ext. lighthouse, dusk"], [6.1, 13.0, "Int. spiral stairs"], [13.0, 20, "Lantern room"]];
    shots.forEach(([a, b, t], k) => s.addText(t, { objectName: `Shot ${k + 1}`, shape: pres.shapes.RECTANGLE, x: at(a) + 0.02, y: y + 0.42, w: (b - a) * PX - 0.04, h: 0.38, fill: { color: C.text2 }, color: C.background1, fontSize: 11, italic: true, align: "center", valign: "middle", margin: 2 }));
    // Dialogue
    lab("dialogue", "Dialogue", y + 0.92);
    const dlg = [[3.2, 5.1, "“Is anyone up there?”"], [9.7, 11.0, "“Hello?”"], [17.2, 20, "“It’s from my father.”"]];
    dlg.forEach(([a, b, t], k) => s.addText(t, { objectName: `Dialogue line ${k + 1}`, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.08, x: at(a), y: y + 0.95, w: (b - a) * PX, h: 0.38, fill: { color: C.accent2 }, color: C.background1, fontSize: 11, align: "center", valign: "middle", margin: 2 }));
    // Description
    lab("description", "Description", y + 1.5);
    const ad = [
      [0.1, 3.0, "Dusk. A lighthouse; one window glows.", "✓ Fits 2.6 of 2.9 s", C.accent3],
      [5.3, 9.5, "Mara climbs the spiral stairs, lantern raised.", "Approved", C.accent2],
      [11.2, 17.0, "At the top: an empty chair, and a letter with her name.", "Locked · take 2", C.text2],
    ];
    ad.forEach(([a, b, t, st, col], k) => {
      s.addText(t, { objectName: `Description line ${k + 1}`, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.08, x: at(a), y: y + 1.42, w: (b - a) * PX, h: 0.6, fill: { color: C.accent1 }, color: C.background1, fontSize: 11, align: "center", valign: "middle", margin: 3 });
      s.addText(st, { objectName: `Description status ${k + 1}`, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.12, x: at(a) + ((b - a) * PX - 1.4) / 2, y: y + 2.1, w: 1.4, h: 0.28, fill: { color: C.background1 }, line: { color: col, width: 1 }, color: col, fontSize: 9, bold: true, align: "center", valign: "middle", margin: 0 });
    });
    // Three cards
    const items = [
      ["LuEye", "Who it serves", "Blind and low-vision viewers, plus anyone listening without watching."],
      ["LuAudioLines", "Where it goes", "In natural pauses, so it never talks over dialogue or key sound."],
      ["LuShieldCheck", "Why it’s asked for", "WCAG 2.1 AA (criterion 1.2.5) calls for it on prerecorded video."],
    ];
    for (let i = 0; i < 3; i++) {
      const x = 0.6 + i * 4.1;
      card(s, `Card ${i + 1}`, x, 4.8, 3.9, 1.85);
      await iconDot(s, `Card ${i + 1}`, items[i][0], x + 0.3, 5.0, 0.7, HEX.orange);
      text(s, `Card ${i + 1} heading`, items[i][1], { x: x + 1.15, y: 5.1, w: 2.6, h: 0.5, fontSize: 18, bold: true, color: C.text2, valign: "middle" });
      text(s, `Card ${i + 1} body`, items[i][2], { x: x + 0.3, y: 5.82, w: 3.3, h: 0.75, fontSize: 14 });
    }
    s.addNotes("Picture twenty seconds of a short drama. A lighthouse at dusk, a woman calls out, climbs the stairs and finds a letter. The dialogue alone never says what she sees. Three short descriptions fill the pauses: the setting, the action, and the reveal. Each one shows what NarrateCue tracks for the writer: whether the line fits its gap, whether it is approved, and whether the take is locked for the final mix." + "\n\n" + "A description tells a listener what the picture shows when the dialogue leaves it out. WCAG 2.1 success criterion 1.2.5 asks for audio description on prerecorded video when the soundtrack leaves out important visuals. Source: W3C, Understanding 1.2.5 (checked Dec 5, 2026): https://www.w3.org/WAI/WCAG21/Understanding/audio-description-prerecorded.html");
  }

  // 3. Built on captions
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Why audio description" });
    T(s, "Start with the captions we already make", "Our caption timestamps show NarrateCue where the pauses are");
    const steps = [
      ["LuCaptions", "Our captions", "SRT or a Premiere text transcript (.txt), or automatic transcription"],
      ["LuWandSparkles", "AI looks at the picture", "Reads the frames around each gap and drafts to the Netflix style guide, timed to fit"],
      ["LuUserCheck", "Our writer approves", "Edit, listen back and approve every line"],
      ["LuAudioLines", "Mix-ready voice-over", "Full-length track, one file per line, and a cue sheet"],
    ];
    for (let i = 0; i < 4; i++) {
      const x = 0.6 + i * 3.1;
      await iconDot(s, `Step ${i + 1}`, steps[i][0], x + 0.85, 2.3, 1.2, i === 2 ? HEX.orange : HEX.blue);
      text(s, `Step ${i + 1} heading`, steps[i][1], { x, y: 3.75, w: 2.9, h: 0.5, fontSize: 20, bold: true, color: C.text2, align: "center" });
      text(s, `Step ${i + 1} body`, steps[i][2], { x: x + 0.15, y: 4.3, w: 2.6, h: 1.0, fontSize: 15, align: "center" });
      if (i < 3) s.addShape(pres.shapes.RIGHT_ARROW, { objectName: `Arrow ${i + 1}`, x: x + 2.4, y: 2.7, w: 0.5, h: 0.4, fill: { color: C.accent5 }, line: { color: C.accent5, width: 0 } });
    }
    card(s, "Takeaway", 0.6, 5.6, 12.1, 0.95, C.background2);
    text(s, "Takeaway text", [
      { text: "No new intake process. ", options: { bold: true, color: C.accent1 } },
      { text: "The same files our caption team delivers become the starting point for description." },
    ], { x: 0.9, y: 5.6, w: 11.5, h: 0.95, fontSize: 18, valign: "middle" });
    s.addNotes(NOTES[2] + "\n\n" + "Where does description work take the most time for you today: writing, timing, recording or finishing? We would use that answer to choose pilot clips and decide who reviews them. Timed captions already mark when people speak, so the gaps are known before anyone writes a word.");
  }

  // 4. Deadlines
  pres.addSection({ title: "The opportunity" });
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "The opportunity" });
    T(s, "Web deadlines and broadcast requirements", "The ADA web rule and the FCC broadcast rule cover different groups");
    const stats = [
      ["Apr 26, 2027", "ADA Title II web and app deadline: state and local governments with a population of 50,000+, except special districts", HEX.orange, "LuLandmark"],
      ["Apr 26, 2028", "Same rule for smaller entities and special district governments", HEX.orange, "LuCalendar"],
      ["87.5 hrs", "Described programming per quarter required of covered ABC, CBS, Fox and NBC affiliates", HEX.blue, "LuTv"],
      ["Jan 1, 2027", "FCC description rules expand to TV markets 121–130", HEX.blue, "LuCalendar"],
    ];
    for (let i = 0; i < 4; i++) {
      const col = i % 2, row = Math.floor(i / 2);
      const x = 0.6 + col * 6.15, y = 2.1 + row * 2.2;
      card(s, `Stat ${i + 1}`, x, y, 5.95, 2.0);
      await iconDot(s, `Stat ${i + 1}`, stats[i][3], x + 0.3, y + 0.35, 0.6, stats[i][2]);
      text(s, `Stat ${i + 1} number`, stats[i][0], { x: x + 1.1, y: y + 0.2, w: 4.6, h: 0.9, fontSize: 40, bold: true, color: col === 0 && row === 0 || i === 1 ? C.accent1 : C.accent2, valign: "middle" });
      text(s, `Stat ${i + 1} label`, stats[i][1], { x: x + 1.1, y: y + 1.1, w: 4.6, h: 0.8, fontSize: 14 });
    }
    text(s, "Sources", "Sources: U.S. DOJ ADA Title II rule (WCAG 2.1 AA), interim final rule Apr 20, 2026; 47 CFR § 79.3; FCC compliance guide DA-24-190. Checked Dec 5, 2026.", { x: 0.6, y: 6.5, w: 12.1, h: 0.35, fontSize: 10, color: C.text1 });
    s.addNotes(NOTES[3] + "\n\n" + "The DOJ's ADA Title II rule uses WCAG 2.1 Level AA, which includes audio description for covered prerecorded video. Updated deadlines: April 26, 2027 for state and local entities with a total population of 50,000 or more (except special district governments), and April 26, 2028 for smaller entities and special district governments. Public schools, community colleges and public universities are among the covered entities; review the rule's exceptions for each project. On the broadcast side, covered network affiliates must provide 87.5 hours of described programming per quarter, and the rule extends to markets 121–130 on January 1, 2027. Check each station's audio delivery specs before quoting broadcast work.\n\nSources (checked Dec 5, 2026):\nDOJ compliance guide: https://www.ada.gov/resources/small-entity-compliance-guide/\nInterim final rule: https://www.govinfo.gov/content/pkg/FR-2026-04-20/html/2026-07663.htm\n47 CFR 79.3: https://www.govinfo.gov/content/pkg/CFR-2025-title47-vol4/pdf/CFR-2025-title47-vol4-sec79-3.pdf\nFCC guide: https://docs.fcc.gov/public/attachments/DA-24-190A1.pdf");
  }

  // 5. What writers can use today
  pres.addSection({ title: "The product" });
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "The product" });
    T(s, "See the fit. Hear the take.", "Everything a writer needs to get each line right, today");
    const rows = [
      ["LuTimer", "See the time budget", "Every line shows how much time it has, and whether it fits"],
      ["LuWandSparkles", "Too long? Get a shorter line", "One click asks the AI for a tighter version; nothing changes until you accept it"],
      ["LuHeadphones", "Listen in context", "Hear the line with a moment of the scene before and after"],
      ["LuAudioLines", "Try another take", "Slower, faster, or another voice, side by side"],
      ["LuSpellCheck", "Fix a pronunciation", "Changes only what you hear; the written script stays intact"],
    ];
    for (let i = 0; i < rows.length; i++) {
      const y = 2.05 + i * 0.93;
      await iconDot(s, `Feature ${i + 1}`, rows[i][0], 0.6, y, 0.65, i === 1 ? HEX.orange : HEX.blue);
      text(s, `Feature ${i + 1} heading`, rows[i][1], { x: 1.45, y: y - 0.05, w: 5.3, h: 0.4, fontSize: 17, bold: true, color: C.text2 });
      text(s, `Feature ${i + 1} body`, rows[i][2], { x: 1.45, y: y + 0.35, w: 5.3, h: 0.45, fontSize: 14 });
    }
    // Mock editor card
    const mx = 7.3, my = 2.05, mw = 5.4;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: "Mock editor card", x: mx, y: my, w: mw, h: 4.55, rectRadius: 0.12, fill: { color: C.background1 }, line: { color: C.background2, width: 1 }, shadow: shadow() });
    text(s, "Mock gap time", "Gap  00:42 → 00:45   ·   2.6 s available", { x: mx + 0.35, y: my + 0.3, w: mw - 0.7, h: 0.4, fontSize: 14, bold: true, color: C.accent2 });
    s.addText("“Now click here…”", { objectName: "Mock dialogue before", x: mx + 0.35, y: my + 0.85, w: mw - 0.7, h: 0.45, fontSize: 14, italic: true, color: C.text1, fill: { color: C.background2 }, margin: 8 });
    s.addText("She selects the blue Save button.", { objectName: "Mock description draft", x: mx + 0.35, y: my + 1.45, w: mw - 0.7, h: 1.0, fontSize: 18, color: C.text2, fill: { color: C.background1 }, line: { color: C.accent1, width: 1.5 }, margin: 12, valign: "middle" });
    await iconDot(s, "Mock fit", "LuCheck", mx + 0.35, my + 2.7, 0.4, HEX.green);
    text(s, "Mock fit label", "Fits: about 2.1 s of 2.6 s", { x: mx + 0.9, y: my + 2.7, w: 3.5, h: 0.4, fontSize: 14, color: C.accent3, valign: "middle", bold: true });
    s.addText("Listen", { objectName: "Mock listen button", shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.08, x: mx + 0.35, y: my + 3.55, w: 1.5, h: 0.55, fill: { color: C.background2 }, color: C.text2, fontSize: 14, bold: true, align: "center", valign: "middle" });
    s.addText("Approve", { objectName: "Mock approve button", shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.08, x: mx + 2.0, y: my + 3.55, w: 1.6, h: 0.55, fill: { color: C.accent1 }, color: C.background1, fontSize: 14, bold: true, align: "center", valign: "middle" });
    s.addNotes(NOTES[4] + "\n\n" + "For a live demo, use an original clip with an important visual and a short pause. Show the draft, edit it, listen back and approve it. The Netflix guide shapes how the tool drafts; your team applies its own editorial and client rules during review. The card on the right is an illustration of the editor, not a screenshot. Netflix guide: https://partnerhelp.netflixstudios.com/hc/en-us/articles/215510667-Audio-Description-Style-Guide-v2-5");
  }

  // 6. Today vs next
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "The product" });
    T(s, "From script to mix-ready audio, today", "The pilot runs on what ships today; the rest is on the roadmap");
    const cols = [
      ["Ready today", HEX.green, "LuCircleCheck", ["Approved script, SRT and WebVTT description tracks", "Voice-over for mixing: full track, each line, cue sheet", "Stem player: original and AD, mute, solo, ducking", "Line review: status, locks, comments and takes"]],
      ["Coming soon", HEX.blue, "LuClock", ["Automatic mix and video export at broadcast loudness", "Extended description (pauses the video when there is no gap)", "Ratings that teach the voice each writer’s taste", "Scripts in Spanish for Latin America (es-419) and US Spanish"]],
    ];
    for (let c = 0; c < 2; c++) {
      const x = 0.6 + c * 6.15;
      card(s, `${cols[c][0]} column`, x, 2.1, 5.95, 4.5);
      text(s, `${cols[c][0]} heading`, cols[c][0], { x: x + 0.4, y: 2.35, w: 5, h: 0.6, fontSize: 24, bold: true, color: c === 0 ? C.accent3 : C.accent2, valign: "middle" });
      for (let i = 0; i < 4; i++) {
        const y = 3.15 + i * 0.84;
        await iconDot(s, `${cols[c][0]} item ${i + 1}`, cols[c][2], x + 0.4, y + 0.08, 0.5, cols[c][1]);
        text(s, `${cols[c][0]} item ${i + 1} text`, cols[c][3][i], { x: x + 1.15, y, w: 4.5, h: 0.66, fontSize: 16, valign: "middle" });
      }
    }
    s.addNotes(NOTES[5] + "\n\n" + "Updated Dec 5, 2026: the voice-over for mixing, WebVTT description tracks and the stem player are now built. The app itself is also available in Spanish.\n\nEarlier note: Today the handoff is an approved script plus timed text. Writers can already fine-tune each line's voice: slower or faster takes, other voices, and a pronunciation list that changes only the sound, never the written text. A finished, mixed track needs a separate finishing step for now. For the pilot, if a listening sample is wanted, agree up front who records and mixes it. Mixed exports, WebVTT description tracks, per-writer ratings and translation into neutral Latin American Spanish (es-419, with a US Spanish variant that keeps US units) are on the roadmap; we would validate mixed exports against your delivery specs before you sell them.");
  }

  // 6b. The full chain works (new in v3)
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "The product" });
    T(s, "The full chain works, end to end", "First test, Dec 5, 2026: captions in, a finished mix out");
    const chain = [
      ["LuCaptions", "Captions in"], ["LuWandSparkles", "AI draft"], ["LuUserCheck", "Writer approves"],
      ["LuAudioLines", "Voice-over zip"], ["LuSlidersHorizontal", "Mixed in Premiere"], ["LuSend", "Finished mix"],
    ];
    for (let i = 0; i < chain.length; i++) {
      const x = 0.6 + i * 1.12;
      await iconDot(s, `Chain ${i + 1}`, chain[i][0], x + 0.2, 2.1, 0.62, i >= 4 ? HEX.orange : HEX.blue);
      text(s, `Chain ${i + 1} label`, chain[i][1], { x: x - 0.05, y: 2.8, w: 1.12, h: 0.6, fontSize: 12, bold: true, color: C.text2, align: "center" });
    }
    card(s, "Mix time stat", 0.6, 3.65, 6.5, 2.95, C.text2);
    text(s, "Mix time number", "~10 min", { x: 0.9, y: 3.8, w: 3.4, h: 1.3, fontSize: 60, bold: true, color: C.accent4, valign: "middle" });
    text(s, "Mix time label", [
      { text: "from captions to a mixed 3-minute program", options: { bold: true, breakLine: true } },
      { text: "About 2 min of script review in the app, then 8 min to mix by hand in Premiere. With a polished app and mix templates, we expect about 5 min in all." },
    ], { x: 0.9, y: 5.05, w: 6.0, h: 1.45, fontSize: 15, color: C.background1 });
    text(s, "Mix time side", "First run, Dec 5, 2026 · 3-min test clip", { x: 4.3, y: 4.1, w: 2.6, h: 0.6, fontSize: 13, italic: true, color: C.background2, valign: "middle" });
    // Real screenshot (772 x 840 px)
    const ih = 4.5, iw = ih * 772 / 840;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: "Stems screenshot frame", x: 8.1, y: 1.95, w: iw + 0.2, h: ih + 0.2, rectRadius: 0.08, fill: { color: C.background1 }, line: { color: C.background2, width: 1 }, shadow: shadow() });
    s.addImage({ objectName: "Stems screenshot", path: path.join(__dirname, "app-stems-v4.png"), x: 8.2, y: 2.05, w: iw, h: ih, altText: "The NarrateCue editor video with a description shown as a subtitle, the Original only / With AD switch, and the stem player with original and AD lanes, mute, solo, volume and ducking." });
    text(s, "Stems caption", "Preview the mix in the editor: original and AD lanes, ducking, subtitles. (Video frame illustrated.)", { x: 7.3, y: 6.62, w: 5.4, h: 0.3, fontSize: 10, italic: true, color: C.text1, align: "right" });
    s.addNotes("The whole chain now works. Captions come in, the AI drafts, a writer approves, and NarrateCue exports a voice-over package. That package has one full-length track already placed in time, a file for each line, and a cue sheet. In the first test, a three-minute program took about ten minutes from captions to mix: about two minutes of script review in the app, plus eight minutes to mix it by hand in Premiere. With the app fully polished, review should take about a minute, and with mix templates the mix about four. Our cost model still assumes a cautious three minutes of review per finished minute, so these first timings are better than the numbers slides assume; the pilot will measure them on more clips. In the editor, the team can preview the mix before exporting: the original sound and the AD on separate lanes, with mute, solo, volume, and the original ducked under each description. The screenshot shows the real editor controls; the video frame is an illustration of the lighthouse scene.\n\nMicro-ask (to the operations lead): Which step should we time most closely in the pilot?");
  }

  // 7. Review tools (real screenshot)
  pres.addSection({ title: "Working together" });
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Working together" });
    T(s, "Our reviewers control what ships", "Review works like a translation tool: every line has a status and its own comments");
    const st = [["Draft", "E5E7EB", C.text1], ["Needs review", "FDE68A", C.text1], ["Approved", "BBF7D0", C.text1], ["Locked", HEX.ink, C.background1]];
    for (let i = 0; i < 4; i++) {
      const x = 0.6 + i * 1.62;
      s.addText(st[i][0], { objectName: `Status ${i + 1}`, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.2, x, y: 2.05, w: 1.38, h: 0.5, fill: { color: st[i][1] }, color: st[i][2], fontSize: 13, bold: true, align: "center", valign: "middle" });
      if (i < 3) s.addShape(pres.shapes.RIGHT_ARROW, { objectName: `Status arrow ${i + 1}`, x: x + 1.4, y: 2.2, w: 0.2, h: 0.2, fill: { color: C.accent5 }, line: { color: C.accent5, width: 0 } });
    }
    const pts = [
      ["LuMessageSquare", "Comments on every line", "Notes for the reviewer, resolved when done. Comments never change the text."],
      ["LuLock", "Lock the exact take", "A locked line keeps the take the final render will use. Unlock to edit."],
      ["LuUserCheck", "Nothing ships unapproved", "A person approves every line before it leaves the building."],
    ];
    for (let i = 0; i < 3; i++) {
      const y = 2.95 + i * 1.25;
      await iconDot(s, `Point ${i + 1}`, pts[i][0], 0.6, y, 0.65, i === 1 ? HEX.orange : HEX.blue);
      text(s, `Point ${i + 1} heading`, pts[i][1], { x: 1.45, y: y - 0.05, w: 4.9, h: 0.4, fontSize: 17, bold: true, color: C.text2 });
      text(s, `Point ${i + 1} body`, pts[i][2], { x: 1.45, y: y + 0.35, w: 4.9, h: 0.7, fontSize: 14 });
    }
    // Real screenshot of the editor (1008 x 445 px)
    const iw = 6.0, ih = iw * 445 / 1008;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: "Screenshot frame", x: 6.6, y: 2.0, w: iw + 0.2, h: ih + 0.2, rectRadius: 0.08, fill: { color: C.background1 }, line: { color: C.background2, width: 1 }, shadow: shadow() });
    s.addImage({ objectName: "Editor screenshot", path: path.join(__dirname, "app-review-crop.png"), x: 6.7, y: 2.1, w: iw, h: ih, altText: "The NarrateCue editor: one description line marked Locked for the final render, another marked Needs review with one open comment." });
    text(s, "Screenshot caption", "The NarrateCue editor today: a locked line, and a line in review with an open comment.", { x: 6.6, y: 2.1 + ih + 0.25, w: iw + 0.2, h: 0.5, fontSize: 12, italic: true, color: C.text1 });
    s.addNotes(NOTES[6]);
  }

  // 8. Two ways to offer it
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Working together" });
    T(s, "Sold under our name, finished in house", "Same clients, same caption files, one more line on the order. A standard mix is included");
    const opts = [
      ["LuPackage", "Our brand", "We quote, bill and deliver under our name. NarrateCue is the internal tool our writers use."],
      ["LuHandshake", "Our localization team", "Writers review every line; the localization team mixes, renders and delivers to each client\u2019s spec."],
    ];
    for (let i = 0; i < 2; i++) {
      const x = 0.6 + i * 6.15;
      card(s, `Option ${i + 1}`, x, 2.1, 5.95, 2.6);
      await iconDot(s, `Option ${i + 1}`, opts[i][0], x + 0.4, 2.4, 0.8, HEX.blue);
      text(s, `Option ${i + 1} title`, opts[i][1], { x: x + 1.45, y: 2.45, w: 4.2, h: 0.7, fontSize: 24, bold: true, color: C.text2, valign: "middle" });
      text(s, `Option ${i + 1} body`, opts[i][2], { x: x + 0.4, y: 3.4, w: 5.2, h: 1.1, fontSize: 16 });
    }
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: "Price card", x: 0.6, y: 4.95, w: 5.95, h: 1.65, rectRadius: 0.12, fill: { color: C.text2 }, line: { color: C.text2, width: 0 } });
    text(s, "Price number", "$6–$15", { x: 0.85, y: 5.05, w: 2.3, h: 1.45, fontSize: 40, bold: true, color: C.accent4, valign: "middle" });
    text(s, "Price label", [
      { text: "per finished minute: client price", options: { bold: true, breakLine: true } },
      { text: "Script and timed text at $6, mixed audio at $12, broadcast spec or rush at $15. Prices to test in the pilot." },
    ], { x: 3.2, y: 5.1, w: 3.2, h: 1.4, fontSize: 13, color: C.background1, valign: "middle" });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: "Post-production card", x: 6.75, y: 4.95, w: 5.95, h: 1.65, rectRadius: 0.12, fill: { color: C.accent1 }, line: { color: C.accent1, width: 0 } });
    text(s, "Post-production number", "+ Extras", { x: 7.0, y: 5.05, w: 2.6, h: 1.45, fontSize: 28, bold: true, color: C.background1, valign: "middle" });
    text(s, "Post-production label", [
      { text: "billed separately when a job needs them", options: { bold: true, breakLine: true } },
      { text: "Custom delivery specs, video re-renders and extra revision rounds. The $12 price includes a standard mix." },
    ], { x: 9.6, y: 5.1, w: 2.95, h: 1.4, fontSize: 13, color: C.background1, valign: "middle" });
    s.addNotes("We sell it under our own name, to the clients who already buy our captions. NarrateCue is the internal tool: our writers draft, check and approve every line, and the localization team mixes, renders and delivers to each client's spec. Suggested prices per finished minute: six dollars for a script and timed text, twelve for mixed audio with a standard mix included, fifteen for broadcast spec or rush. Extras such as custom delivery specs, video re-renders and extra revision rounds are billed separately. The first manual mix took about eight minutes. How the work is staffed and run is a separate conversation after the pilot decision.\n\nMicro-ask (to leadership): Which kind of caption job would be the best fit for this add-on?");
  }

  // 8b. Client prices, margins and markups (v3)
  pres.addSection({ title: "The numbers" });
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "The numbers" });
    T(s, "Proposed prices, with room to spare", "Proposed client prices per finished minute, against our estimated direct cost");
    const head = (t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.text2 }, fontSize: 14, align: "center" } });
    const cell = (t, o = {}) => ({ text: t, options: { fontSize: 14, color: C.text1, align: "center", ...o } });
    const rows = [
      [head("What the client buys"), head("Client price"), head("Est. direct cost"), head("Est. gross margin"), head("Price ÷ cost"), head("Published references")],
      [cell("AD script + timed text (SRT, WebVTT)", { align: "left", bold: true, color: C.text2 }), cell("$6", { bold: true, color: C.accent1, fontSize: 18 }), cell("$2.15"), cell("64%", { bold: true }), cell("2.8×"), cell("$9 pro script + synthetic voice¹", { fontSize: 12 })],
      [cell("Mixed AD audio, delivered", { align: "left", bold: true, color: C.text2 }), cell("$12", { bold: true, color: C.accent1, fontSize: 18 }), cell("$2.43"), cell("80%", { bold: true }), cell("4.9×"), cell("$18 studio mix¹; $15–30 traditional²", { fontSize: 12 })],
      [cell("Broadcast spec or rush", { align: "left", bold: true, color: C.text2 }), cell("$15", { bold: true, color: C.accent1, fontSize: 18 }), cell("$2.83"), cell("81%", { bold: true }), cell("5.3×"), cell("$15–75 traditional²", { fontSize: 12 })],
    ];
    s.addTable(rows, { objectName: "Price table", x: 0.6, y: 2.0, w: 12.1, colW: [3.5, 1.5, 1.4, 1.5, 1.2, 3.0], rowH: [0.55, 0.75, 0.75, 0.75], border: { type: "solid", pt: 1, color: HEX.mist }, fill: { color: HEX.white }, valign: "middle", margin: [0.05, 0.12, 0.05, 0.12] });
    const pts = [
      ["LuCirclePlus", "Doubles a caption order", "Captions sell at $8–12 a minute. AD adds $6–15 a minute to the same job, from the same caption file."],
      ["LuTrendingUp", "Margin grows with the mix", "Writer review is most of the cost. Mixing is minutes per program, so delivered audio earns the most."],
      ["LuScale", "Under published rates", "$12 with a standard mix, against 3Play Media’s published $18 studio mix."],
    ];
    for (let i = 0; i < 3; i++) {
      const x = 0.6 + i * 4.1;
      card(s, `Point ${i + 1}`, x, 5.0, 3.9, 1.55);
      await iconDot(s, `Point ${i + 1}`, pts[i][0], x + 0.25, 5.2, 0.55, i === 1 ? HEX.orange : HEX.blue);
      text(s, `Point ${i + 1} title`, pts[i][1], { x: x + 0.95, y: 5.2, w: 2.85, h: 0.5, fontSize: 15, bold: true, color: C.text2, valign: "middle" });
      text(s, `Point ${i + 1} body`, pts[i][2], { x: x + 0.25, y: 5.75, w: 3.5, h: 0.8, fontSize: 12 });
    }
    text(s, "Footnote", "Direct cost = software plus writer review (3 min per finished minute at $40/h) plus mix time; assumptions to confirm in the pilot. ¹3Play Media price list. ²Industry ranges (Cooper Hewitt toolkit; ACB AD Project guide). Checked Dec 5, 2026.", { x: 0.6, y: 6.62, w: 12.1, h: 0.3, fontSize: 9, color: C.text1 });
    s.addNotes("These are suggested client prices per finished minute of program. Direct cost includes the software, about three minutes of writer review per finished minute at forty dollars an hour, and the mix time. Writer review is most of the cost, so the margin is highest on mixed audio, where the price goes up but the cost barely moves. For comparison: 3Play Media lists nine dollars a minute for a professional script with a synthetic voice and eighteen for a studio mix. Traditional AD runs fifteen to thirty dollars a minute and more. The costs are planning assumptions: the pilot measures the real writer and mix time.\n\nSources (checked Dec 5, 2026): https://www.3playmedia.com/pricing-list/ ; https://adp.acb.org/docs/Beginners-Guide-to-Audio-Description.pdf ; ROI model: docs/marketing/2026-12-05-014-narratecue-roi-projection.md");
  }

  // 8c. 12-month ROI (v3)
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "The numbers" });
    T(s, "Year one: what AD could add", "12 months at the suggested prices, three adoption scenarios from existing caption clients");
    s.addChart(pres.charts.BAR, [
      { name: "Estimated revenue", labels: ["Cautious", "Base", "Upside"], values: [8100, 46725, 139028] },
      { name: "Estimated gross profit", labels: ["Cautious", "Base", "Upside"], values: [2888, 36223, 109118] },
    ], {
      objectName: "ROI chart", x: 0.6, y: 1.95, w: 7.4, h: 4.6, barDir: "col", barGapWidthPct: 60,
      chartColors: [HEX.blue, HEX.orange], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "$#,##0", dataLabelFontSize: 11, dataLabelFontFace: "+mn-lt",
      showLegend: true, legendPos: "t", legendFontSize: 12, legendFontFace: "+mn-lt",
      catAxisLabelColor: HEX.text, catAxisLabelFontSize: 14, catAxisLabelFontFace: "+mn-lt",
      valAxisLabelColor: HEX.text, valAxisLabelFontSize: 11, valAxisLabelFormatCode: "$#,##0", valAxisLabelFontFace: "+mn-lt",
      valGridLine: { color: HEX.mist, size: 1 }, catGridLine: { style: "none" },
    });
    const stats = [
      ["~200%", "return on added cost in the base case", "4,450 finished minutes; profit about $31k after setup and running costs", HEX.orange],
      ["78%", "gross margin in the base case", "Most minutes delivered as mixed audio at $12", HEX.blue],
      ["5 hours", "of writer time saved per 100 finished minutes", "Versus writing from scratch (3 vs 6 min per minute)", HEX.green],
    ];
    for (let i = 0; i < 3; i++) {
      const y = 1.95 + i * 1.55;
      card(s, `Stat ${i + 1}`, 8.3, y, 4.4, 1.4);
      text(s, `Stat ${i + 1} number`, stats[i][0], { x: 8.5, y: y + 0.1, w: 4.0, h: 0.6, fontSize: 28, bold: true, color: i === 0 ? C.accent1 : i === 1 ? C.accent2 : C.accent3, valign: "middle" });
      text(s, `Stat ${i + 1} label`, stats[i][1], { x: 8.5, y: y + 0.68, w: 4.0, h: 0.3, fontSize: 12, bold: true, color: C.text2 });
      text(s, `Stat ${i + 1} body`, stats[i][2], { x: 8.5, y: y + 0.98, w: 4.0, h: 0.38, fontSize: 11 });
    }
    text(s, "Footnote", "Planning model, not a forecast. Finished minutes: 900 / 4,450 / 12,525 (cautious loses about $7k after setup). Assumes 100 eligible caption accounts, 2–12% buying AD; the pilot replaces these.", { x: 0.6, y: 6.6, w: 12.1, h: 0.35, fontSize: 9, color: C.text1 });
    s.addNotes("This is a planning model, not a forecast. It keeps the adoption and cost assumptions from our ROI model and applies the suggested prices: six dollars for a script, twelve for mixed audio. In the base case, about one in eight eligible caption clients buys AD by month twelve, and the year brings about forty-seven thousand dollars in AD revenue and about thirty-six thousand in gross profit. After setup and running costs, that's about thirty-one thousand dollars of profit, roughly two dollars back for every dollar added. The cautious case loses money in year one, which is why we start with a three-week internal pilot: it replaces these assumptions with real timings, and a paid trial with real orders.\n\nWorking: revenue = minutes x (mixed share x $12 + script share x $6). Direct costs per scenario as in the ROI model (docs/marketing/2026-12-05-014-narratecue-roi-projection.md). Setup and running costs: $10,000 cautious, $5,000 base, $2,200 upside. Upside direct cost uses the same per-minute costs as the price table ($2.43 mixed, $2.15 script, 85% mixed): about $29,900, so gross profit is about $109,100 and profit about $106,900.");
  }

  // 9. Pilot
  pres.addSection({ title: "The pilot" });
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "The pilot" });
    T(s, "Three clips. Three weeks.", "3 short English clips, 20–30 source minutes, with different amounts of room to narrate");
    s.addShape(pres.shapes.LINE, { objectName: "Timeline line", x: 1.4, y: 2.75, w: 10.5, h: 0, line: { color: C.accent5, width: 3 } });
    const weeks = [
      ["Week 1", "Set up", "Name the reviewer, clear the clips, agree the quality checklist, time a manual baseline"],
      ["Week 2", "Produce", "Run the full chain: review every line, export the voice-over, localization team mixes and delivers"],
      ["Week 3", "Decide", "Listening review with a blind or low-vision reviewer if arranged, compare time, decide"],
    ];
    for (let i = 0; i < 3; i++) {
      const x = 0.6 + i * 4.1;
      s.addText(String(i + 1), { objectName: `Week ${i + 1} dot`, shape: pres.shapes.OVAL, x: x + 0.5, y: 2.4, w: 0.7, h: 0.7, fill: { color: i === 2 ? C.accent1 : C.accent2 }, color: C.background1, fontSize: 20, bold: true, align: "center", valign: "middle" });
      text(s, `Week ${i + 1} label`, [{ text: weeks[i][0] + "  ", options: { color: C.accent2 } }, { text: weeks[i][1] }], { x: x + 0.5, y: 3.3, w: 3.5, h: 0.5, fontSize: 20, bold: true, color: C.text2 });
      text(s, `Week ${i + 1} body`, weeks[i][2], { x: x + 0.5, y: 3.85, w: 3.4, h: 1.2, fontSize: 15 });
    }
    const clips = [["LuLandmark", "Public-information explainer"], ["LuFilm", "Training clip"], ["LuMic", "Dialogue-heavy scene"]];
    for (let i = 0; i < 3; i++) {
      const x = 0.6 + i * 4.1;
      card(s, `Clip ${i + 1}`, x, 5.35, 3.9, 1.0);
      await iconDot(s, `Clip ${i + 1}`, clips[i][0], x + 0.25, 5.53, 0.64, HEX.orange);
      text(s, `Clip ${i + 1} label`, clips[i][1], { x: x + 1.05, y: 5.35, w: 2.7, h: 1.0, fontSize: 16, bold: true, color: C.text2, valign: "middle" });
    }
    s.addNotes(NOTES[8] + "\n\n" + "One week each for setup and baseline, assisted production, and review. Assumes rights-cleared, non-client clips, an available reviewer and, if a timed listening sample is wanted, an agreed finishing owner. Deliverables: approved scripts, timed files and a scorecard. Decide at kickoff whether any listening sample is made in-house or with a production partner. All figures here are estimates.");
  }

  // 10. Scorecard
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "The pilot" });
    T(s, "Measure time, quality, and full cost", "Same editorial standard on both passes, measured on comparable work");
    card(s, "Headline stat", 0.6, 2.1, 4.6, 4.5, C.text2);
    text(s, "Headline number", "20%", { x: 0.9, y: 2.5, w: 4.0, h: 1.6, fontSize: 80, bold: true, color: C.accent4, align: "center", valign: "middle" });
    text(s, "Headline label", "less hands-on time per source minute, from intake to approved script (proposed target)", { x: 0.95, y: 4.3, w: 3.9, h: 1.6, fontSize: 17, color: C.background1, align: "center" });
    const gates = [
      ["LuShieldCheck", "Quality gate", "Every line approved by a person; no unresolved major errors or dialogue overlap"],
      ["LuHeadphones", "Listening review", "A blind or low-vision reviewer can follow the key visual events"],
      ["LuScale", "Cost check", "Software, writer time and mix time per program, against our current approach"],
    ];
    for (let i = 0; i < 3; i++) {
      const y = 2.1 + i * 1.55;
      card(s, `Gate ${i + 1}`, 5.5, y, 7.2, 1.4);
      await iconDot(s, `Gate ${i + 1}`, gates[i][0], 5.8, y + 0.35, 0.7, HEX.blue);
      text(s, `Gate ${i + 1} title`, gates[i][1], { x: 6.75, y: y + 0.18, w: 5.7, h: 0.45, fontSize: 19, bold: true, color: C.text2 });
      text(s, `Gate ${i + 1} body`, gates[i][2], { x: 6.75, y: y + 0.65, w: 5.7, h: 0.65, fontSize: 15 });
    }
    s.addNotes(NOTES[9] + "\n\n" + "20% is a proposed pass threshold for this pilot. Time the usual process and the assisted process on matched clips with the same review checklist. Track finishing time and cost separately so a faster draft cannot hide a slower mix. A major error is a missed or wrong visual detail that changes the meaning.");
  }

  // 11. Risks (table)
  {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "The pilot" });
    T(s, "Name the owners before uploading", "A person stays in charge of quality, media and delivery");
    const head = (t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.text2 }, fontSize: 15 } });
    const cell = (t, b) => ({ text: t, options: { fontSize: 14, bold: !!b, color: b ? C.text2 : C.text1 } });
    const rows = [
      [head("Risk"), head("How we handle it"), head("Owner")],
      [cell("Wrong or missing detail", 1), cell("A trained writer checks each line against the picture, then listens through"), cell("Our writer")],
      [cell("Crowded dialogue", 1), cell("Retime where there’s room; route hard scenes to the manual workflow"), cell("Our writer")],
      [cell("Media rights and privacy", 1), cell("Start on rights-cleared, non-client clips; agree access, AI providers, retention and deletion first"), cell("Pilot owner")],
      [cell("Mix and delivery", 1), cell("Localization team mixes from the voice-over package; checks loudness and delivery spec per client"), cell("Localization team")],
      [cell("Client expectations", 1), cell("Confirm voice permissions, AI disclosure and delivery specs per job"), cell("Our team")],
    ];
    s.addTable(rows, { objectName: "Risk table", x: 0.6, y: 2.05, w: 12.1, colW: [3.0, 7.0, 2.1], rowH: 0.72, border: { type: "solid", pt: 1, color: HEX.mist }, fill: { color: HEX.white }, valign: "middle", margin: [0.06, 0.15, 0.06, 0.15] });
    s.addNotes(NOTES[10] + "\n\n" + "One named support contact on each side during the pilot, with a clear fallback to the manual process if anything stalls. For a mixed sample, the finishing owner listens for clashes with dialogue and important sound, then checks the mix in the intended player. Human narration remains an option when a job calls for it.");
  }

  // 12. Close
  pres.addSection({ title: "Next step" });
  {
    const s = pres.addSlide({ masterName: "DARK", sectionTitle: "Next step" });
    T(s, "Today’s decision: a 3-week pilot", "Approve an internal pilot on three English clips, 20–30 source minutes. At the results review we decide: paid trial, adjust, or stop.");
    const x = 7.9, w = 4.8;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { objectName: "Decision card", x, y: 1.5, w, h: 4.6, rectRadius: 0.15, fill: { color: C.background1 }, line: { color: C.background1, width: 0 } });
    const fields = ["Pilot owner", "Editorial reviewer", "Kickoff date", "Results review date"];
    for (let i = 0; i < 4; i++) {
      const y = 1.9 + i * 1.0;
      text(s, `Field ${i + 1} label`, fields[i], { x: x + 0.4, y, w: w - 0.8, h: 0.4, fontSize: 16, bold: true, color: C.text2 });
      s.addShape(pres.shapes.LINE, { objectName: `Field ${i + 1} line`, x: x + 0.4, y: y + 0.8, w: w - 0.8, h: 0, line: { color: C.accent5, width: 1.5 } });
    }
    s.addNotes(NOTES[11] + "\n\n" + "Say aloud: Can we approve this scope today and fill in these four fields?  I'll bring a short demo, the file checklist and a draft scorecard. At the results review we either move to a paid trial, adjust the scope, or stop, based on what the team measured.");
  }

  const out = path.resolve(OUT);
  await pres.writeFile({ fileName: out });
  await applyTheme(out, THEME);
  console.log("wrote", out);
})().catch((e) => { console.error(e); process.exit(1); });
