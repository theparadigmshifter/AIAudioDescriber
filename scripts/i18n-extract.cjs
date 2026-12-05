/**
 * Wraps the app's on-screen English texts in tx("…") so they can be translated,
 * and (with --check) lists every text the app shows that es.json lacks.
 *   node scripts/i18n-extract.cjs --write    wrap texts in the files below
 *   node scripts/i18n-extract.cjs --keys     print every key as JSON
 *   node scripts/i18n-extract.cjs --check    keys plus any text not yet wrapped (used by the test)
 * Only touches: JSX text, title/placeholder/aria-label/alt attributes,
 * strings and templates shown in JSX, and toast titles and descriptions.
 */
const ts = require("typescript");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "client", "src");
const SKIP = new Set([
  "components/configuration-panel.tsx", "components/detailed-progress.tsx", "components/emotion-timeline.tsx",
  "components/enhanced-video-sync.tsx", "components/file-list.tsx", "components/progress-pipeline.tsx",
  "pages/enhanced-script-editor.tsx", "components/language-switcher.tsx", "main.tsx",
]);
const ATTRS = new Set(["title", "placeholder", "aria-label", "alt"]);
const FN = "tx";
const hasWords = (s) => /[A-Za-z]{2,}/.test(s);
const ENT = { "&apos;": "'", "&quot;": '"', "&amp;": "&", "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&rarr;": "→", "&larr;": "←", "&hellip;": "…", "&mdash;": "—", "&ndash;": "–", "&times;": "×" };
const decode = (s) => s.replace(/&[a-z]+;|&#\d+;/g, (m) => ENT[m] ?? (m.startsWith("&#") ? String.fromCharCode(+m.slice(2, -1)) : m));
const jsxNorm = (raw) => raw.split(/\r?\n/).map((l, i, a) => (i === 0 ? l.replace(/\s+$/, a.length > 1 ? "" : l.match(/\s*$/)[0]) : i === a.length - 1 ? l.replace(/^\s+/, "") : l.trim())).filter((l) => l !== "").join(" ");

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === "ui" ? [] : files(p);
    return p.endsWith(".tsx") ? [p] : [];
  });
}

function handleFile(file, write) {
  const rel = path.relative(ROOT, file).split(path.sep).join("/");
  if (SKIP.has(rel)) return { keys: [], changed: false };
  const src = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const edits = []; const keys = [];
  const call = (key, vars) => { keys.push(key); return `${FN}(${JSON.stringify(key)}${vars ? `, { ${vars} }` : ""})`; };
  const isText = (n) => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);
  // A string or template → replacement code, or null.
  const strCode = (n) => {
    if (isText(n)) return hasWords(n.text) ? call(n.text) : null;
    if (ts.isTemplateExpression(n)) {
      let key = n.head.text; const names = []; const vars = [];
      n.templateSpans.forEach((sp, i) => {
        const e = sp.expression; const txt = e.getText(sf);
        let name = (txt.match(/([A-Za-z_][A-Za-z0-9_]*)\s*$/) || [])[1] || `v${i}`;
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(txt.replace(/[?.!]/g, "").replace(/\(\)/g, "")) || names.includes(name)) name = `v${i}`;
        names.push(name); vars.push(name === txt ? name : `${name}: ${txt}`);
        key += `{{${name}}}` + sp.literal.text;
      });
      return hasWords(key.replace(/\{\{[^}]+\}\}/g, "")) ? call(key, vars.join(", ")) : null;
    }
    return null;
  };
  // Strings inside a JSX expression: plain, a ? "x" : "y", c && "x", (…)
  const inExpr = (e) => {
    if (!e) return;
    if (ts.isParenthesizedExpression(e)) return inExpr(e.expression);
    if (ts.isConditionalExpression(e)) { inExpr(e.whenTrue); inExpr(e.whenFalse); return; }
    if (ts.isBinaryExpression(e) && (e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || e.operatorToken.kind === ts.SyntaxKind.BarBarToken || e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)) { inExpr(e.right); return; }
    const code = strCode(e);
    if (code) edits.push([e.getStart(sf), e.getEnd(), code]);
  };
  const visit = (n) => {
    if (ts.isJsxText(n)) {
      const raw = n.getFullText(sf);
      if (hasWords(raw) && !/[{}]/.test(raw)) {
        const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
        const core = raw.slice(lead.length, raw.length - trail.length);
        const key = decode(jsxNorm(core));
        if (!/&[a-z#0-9]+;/.test(key)) edits.push([n.getFullStart() + lead.length, n.getEnd() - trail.length, `{${call(key)}}`]);
      }
    } else if (ts.isJsxAttribute(n) && ATTRS.has(n.name.getText(sf)) && n.initializer) {
      const init = n.initializer;
      if (ts.isStringLiteral(init)) { if (hasWords(init.text)) edits.push([init.getStart(sf), init.getEnd(), `{${call(init.text)}}`]); }
      else if (ts.isJsxExpression(init)) inExpr(init.expression);
      return;
    } else if (ts.isJsxExpression(n) && n.parent && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))) {
      inExpr(n.expression);
    } else if (ts.isPropertyAssignment(n) && ["label", "title", "body"].includes(n.name.getText(sf)) && (isText(n.initializer) || ts.isTemplateExpression(n.initializer))) {
      inExpr(n.initializer);
    } else if (ts.isCallExpression(n) && /(^|\.)toast$/.test(n.expression.getText(sf))) {
      for (const a of n.arguments) if (ts.isObjectLiteralExpression(a)) for (const p of a.properties)
        if (ts.isPropertyAssignment(p) && ["title", "description"].includes(p.name.getText(sf))) inExpr(p.initializer);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!edits.length) return { keys, changed: false };
  if (write) {
    edits.sort((a, b) => b[0] - a[0]);
    let out = src;
    for (const [s, e, c] of edits) out = out.slice(0, s) + c + out.slice(e);
    if (!/import \{ t as tx \} from "@\/i18n";/.test(out)) {
      const lastImport = [...out.matchAll(/^import [^;]*;\s*$/gm)].pop();
      const at = lastImport ? lastImport.index + lastImport[0].length : 0;
      out = out.slice(0, at) + `\nimport { t as tx } from "@/i18n";` + out.slice(at);
    }
    fs.writeFileSync(file, out);
  }
  return { keys, changed: true, rel, n: edits.length };
}

const mode = process.argv[2];
// Keys already wrapped: tx("…") literals in the source.
const wrapped = (src) => [...src.matchAll(/\btx\(("(?:[^"\\]|\\.)*")/g)].map((m) => JSON.parse(m[1]));
const all = new Set();
const unwrapped = [];
for (const f of files(ROOT)) {
  const r = handleFile(f, mode === "--write");
  if (mode === "--write" && r.changed) console.log(r.n, r.rel);
  if (mode === "--check" && r.changed) unwrapped.push(`${r.rel}: ${r.keys.join(" | ")}`);
  r.keys.forEach((k) => all.add(k));
}
// Texts kept in shared files and translated where they are shown: tx(LINE_STATUS_LABEL[s]).
const shared = fs.readFileSync(path.join(ROOT, "..", "..", "shared", "line-review.ts"), "utf8");
const statusBlock = (shared.match(/LINE_STATUS_LABEL[^{]*\{([^}]*)\}/) || [])[1] || "";
const brand = fs.readFileSync(path.join(ROOT, "..", "..", "shared", "brand.ts"), "utf8");
const tagline = (brand.match(/TAGLINE:\s*"([^"]+)"/) || [])[1];
if (tagline && (mode === "--keys" || mode === "--check")) all.add(tagline);
if (mode === "--keys" || mode === "--check") [...statusBlock.matchAll(/:\s*"([^"]+)"/g)].forEach((m) => all.add(m[1]));
if (mode === "--keys" || mode === "--check") for (const f of files(ROOT)) wrapped(fs.readFileSync(f, "utf8")).forEach((k) => all.add(k));
if (mode === "--keys") console.log(JSON.stringify([...all].sort(), null, 1));
if (mode === "--check") console.log(JSON.stringify({ keys: [...all].sort(), unwrapped }));
