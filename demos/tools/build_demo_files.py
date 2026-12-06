#!/usr/bin/env python3
"""
Builds the text files of the three demo packages (subtitles cut to each 5-minute
clip, stress-test variants, and each screenplay as Final Draft .fdx and PDF).

    python3 demos/tools/build_demo_files.py [SOURCE_DIR]

SOURCE_DIR (default /var/tmp/demos/src) holds the downloaded originals listed in
demos/README.md ("Rebuilding"). Video clips are made with demos/tools/make_clips.sh.
Only standard Python and reportlab are needed.
"""
import json
import re
import sys
import unicodedata
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else "/var/tmp/demos/src")
CLIP_MS = 300_000

# ---------------------------------------------------------------- subtitles

TIME = re.compile(r"(\d+):(\d\d):(\d\d)[,.](\d{1,3})")


def to_ms(t: str) -> int:
    h, m, s, frac = TIME.match(t.strip()).groups()
    return ((int(h) * 60 + int(m)) * 60 + int(s)) * 1000 + int(frac.ljust(3, "0"))


def stamp(ms: int, sep: str = ",") -> str:
    h, rest = divmod(ms, 3_600_000)
    m, rest = divmod(rest, 60_000)
    s, msr = divmod(rest, 1000)
    return f"{h:02}:{m:02}:{s:02}{sep}{msr:03}"


def read_srt(path: Path, encoding: str = "utf-8-sig"):
    text = path.read_bytes().decode(encoding).replace("\r\n", "\n").replace("\r", "\n")
    cues = []
    for block in re.split(r"\n\s*\n", text.strip()):
        lines = [l.rstrip() for l in block.split("\n") if l.strip()]
        i = next((k for k, l in enumerate(lines) if "-->" in l), None)
        if i is None:
            continue
        a, b = lines[i].split("-->")
        cues.append({"start": to_ms(a), "end": to_ms(b.split()[0]), "lines": lines[i + 1:]})
    return cues


def window(cues, start_ms: int, length_ms: int = CLIP_MS):
    """Cues inside [start, start+length), shifted so the clip starts at 0."""
    out = []
    for c in cues:
        if c["end"] <= start_ms or c["start"] >= start_ms + length_ms:
            continue
        out.append({**c, "start": max(0, c["start"] - start_ms), "end": min(length_ms, c["end"] - start_ms)})
    return out


def srt_text(cues, crlf=False, sep=",", numbers=True) -> str:
    parts = []
    for n, c in enumerate(cues, 1):
        head = [str(n)] if numbers else []
        parts.append("\n".join(head + [f"{stamp(c['start'], sep)} --> {stamp(c['end'], sep)}"] + c["lines"]))
    text = "\n\n".join(parts) + "\n"
    return text.replace("\n", "\r\n") if crlf else text


def write(path: Path, text: str, encoding="utf-8", bom=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = text.encode(encoding)
    path.write_bytes((b"\xef\xbb\xbf" if bom else b"") + data)
    print(f"  {path.relative_to(ROOT)}  ({len(data)} bytes)")


# ---------------------------------------------------------------- screenplay parsing (Fountain subset)

SCENE = re.compile(r"^(INT|EXT|INT\./EXT|I/E)[. ].*", re.I)
SCENE_NO = re.compile(r"\s*#([\w.-]+)#\s*$")


def parse_fountain(path: Path):
    raw = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    head, _, body = raw.partition("\n\n")
    title = {}
    for line in head.split("\n"):
        k, _, v = line.partition(":")
        title[k.strip()] = v.strip()
    elements = []
    for block in re.split(r"\n\s*\n", body.strip()):
        lines = block.split("\n")
        first = lines[0].strip()
        if SCENE.match(first):
            m = SCENE_NO.search(first)
            elements.append(("scene", SCENE_NO.sub("", first).upper(), m.group(1) if m else None))
        elif first.endswith("TO:") and first.isupper() or first in ("FADE IN:", "FADE OUT."):
            elements.append(("transition", first, None))
        elif first.isupper() and len(lines) > 1 and not first.startswith("SUPER"):
            elements.append(("character", first, None))
            for l in lines[1:]:
                l = l.strip()
                elements.append(("parenthetical" if l.startswith("(") else "dialogue", l, None))
        else:
            elements.append(("action", " ".join(l.strip() for l in lines), None))
    return title, elements


def dialogue_by_speaker(elements):
    """[(speaker, text)] in order, speaker without (V.O.)/(CONT'D) extensions."""
    out, who = [], None
    for kind, text, _ in elements:
        if kind == "character":
            who = re.sub(r"\s*\(.*?\)", "", text).strip()
        elif kind == "dialogue" and who:
            out.append((who, text))
    return out


def norm(s: str) -> str:
    """Lower case, letters and digits only, single spaces: for matching subtitles to script lines."""
    s = unicodedata.normalize("NFKD", s).lower().replace("-", " ")
    return " ".join(re.sub(r"[^a-z0-9 ]+", "", s).split())


def label_speakers(cues, elements):
    """Adds "NAME: " to each cue whose words are found in one speaker's line of the screenplay."""
    said = [(who, norm(text)) for who, text in dialogue_by_speaker(elements)]
    out = []
    for c in cues:
        words = norm(" ".join(c["lines"]))
        who = next((w for w, t in said if words and words in t), None)
        lines = list(c["lines"])
        if who:
            lines[0] = f"{who}: {lines[0]}"
        out.append({**c, "lines": lines})
    return out


# ---------------------------------------------------------------- Final Draft (.fdx)

FDX_TYPE = {"scene": "Scene Heading", "action": "Action", "character": "Character",
            "dialogue": "Dialogue", "parenthetical": "Parenthetical", "transition": "Transition"}


def fdx(title, elements) -> str:
    paras = []
    for kind, text, number in elements:
        num = f' Number="{escape(number)}"' if number else ""
        paras.append(f'    <Paragraph Type="{FDX_TYPE[kind]}"{num}>\n      <Text>{escape(text)}</Text>\n    </Paragraph>')
    tp = [f'      <Paragraph Alignment="Center" Type="Action"><Text>{escape(title.get(k, ""))}</Text></Paragraph>'
          for k in ("Title", "Credit", "Source", "Notes", "Draft date") if title.get(k)]
    return ('<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n'
            '<FinalDraft DocumentType="Script" Template="No" Version="5">\n'
            "  <Content>\n" + "\n".join(paras) + "\n  </Content>\n"
            "  <TitlePage>\n    <Content>\n" + "\n".join(tp) + "\n    </Content>\n  </TitlePage>\n"
            "</FinalDraft>\n")


# ---------------------------------------------------------------- PDF (industry layout, Courier 12)

def pdf(title, elements, out: Path):
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas
    from reportlab.lib.units import inch
    from textwrap import wrap

    out.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(out), pagesize=letter)
    c.setTitle(title.get("Title", "Screenplay"))
    c.setAuthor("AIAudioDescriber test material")
    W, H = letter
    LH = 12  # one line of Courier 12 = 1/6 inch
    top, bottom = H - 1 * inch, 1 * inch

    # Title page
    c.setFont("Courier", 12)
    y = H / 2 + 2 * inch
    for line in wrap(title.get("Title", ""), 50):
        c.drawCentredString(W / 2, y, line); y -= LH
    y -= 2 * LH
    for k in ("Credit", "Source"):
        for line in wrap(title.get(k, ""), 60):
            c.drawCentredString(W / 2, y, line); y -= LH
        y -= LH
    y = 2.2 * inch
    for line in wrap(title.get("Notes", ""), 60) + ["", title.get("Draft date", "")]:
        c.drawString(1.5 * inch, y, line); y -= LH
    c.showPage()

    page = 1
    y = top

    def new_page():
        nonlocal page, y
        c.showPage()
        page += 1
        c.setFont("Courier", 12)
        c.drawRightString(W - 1 * inch, H - 0.5 * inch, f"{page}.")
        y = top

    c.setFont("Courier", 12)
    layout = {  # left edge, width in characters
        "scene": (1.5, 57), "action": (1.5, 60), "character": (3.7, 38),
        "parenthetical": (3.1, 25), "dialogue": (2.5, 35), "transition": (6.0, 20),
    }
    prev = None
    for kind, text, number in elements:
        left, width = layout[kind]
        lines = wrap(text, width) or [""]
        gap = 0 if kind in ("dialogue", "parenthetical") and prev in ("character", "parenthetical", "dialogue") else 1
        if kind == "scene":
            gap = 2 if prev else 0
        need = (gap + len(lines)) * LH
        if y - need < bottom:
            # Keep a character cue with its first line of dialogue; mark split speeches.
            if kind in ("dialogue", "parenthetical") and prev in ("dialogue", "parenthetical"):
                c.drawString(3.7 * inch, y - LH, "(MORE)")
                new_page()
                c.drawString(3.7 * inch, y, f"{last_character} (CONT'D)")
                y -= LH
                gap = 0
            else:
                new_page()
                gap = 0
        y -= gap * LH
        for i, line in enumerate(lines):
            if kind == "transition":
                c.drawRightString(W - 1 * inch, y, line)
            else:
                c.drawString(left * inch, y, line)
            if kind == "scene" and i == 0 and number:
                c.drawString(0.9 * inch, y, number)
                c.drawRightString(W - 0.6 * inch, y, number)
            y -= LH
        if kind == "character":
            last_character = re.sub(r"\s*\(CONT'D\)", "", text)
        prev = kind
    c.save()
    print(f"  {out.relative_to(ROOT)}  ({page} pages + title page)")


def screenplay_formats(fountain: Path):
    title, elements = parse_fountain(fountain)
    write(fountain.with_suffix(".fdx"), fdx(title, elements))
    pdf(title, elements, fountain.with_suffix(".pdf"))
    return elements


# ---------------------------------------------------------------- the three packages

def tears_of_steel():
    d = ROOT / "tears-of-steel"
    print("Tears of Steel")
    elements = screenplay_formats(d / "screenplay" / "tears-of-steel_clip.fountain")
    en = read_srt(SRC / "TOS-en.srt")
    clip = window(en, 0)
    write(d / "subtitles" / "tears-of-steel_en.srt", srt_text(clip))
    for lang, name in (("es", "TOS-es.srt"), ("fr", "TOS-fr.srt"), ("de", "TOS-de.srt"), ("it", "TOS-it.srt"), ("ja", "TOS-JP.srt")):
        write(d / "subtitles" / "translations" / f"tears-of-steel_{lang}.srt", srt_text(window(read_srt(SRC / name), 0)))
    s = d / "stress"
    write(s / "01_whole-film-subtitles_en.srt", srt_text(en, crlf=True))
    write(s / "02_timecode-starts-at-01h_en.srt", srt_text([{**c, "start": c["start"] + 3_600_000, "end": c["end"] + 3_600_000} for c in clip]))
    write(s / "03_speaker-names_en.srt", srt_text(label_speakers(clip, elements)))
    es = window(read_srt(SRC / "TOS-es.srt"), 0)
    write(s / "04_not-utf8-latin1_es.srt", srt_text(es, crlf=True), encoding="latin-1")
    vtt = "WEBVTT\n\n" + "\n\n".join(f"{stamp(c['start'], '.')} --> {stamp(c['end'], '.')}\n" + "\n".join(c["lines"]) for c in clip) + "\n"
    write(s / "05_webvtt_en.vtt", vtt)
    write(s / "06_messy-formatting_en.srt", messy(clip))


def messy(cues) -> str:
    """Real-world damage seen in client files, all in one file."""
    out = []
    for n, c in enumerate(cues, 1):
        a, b = stamp(c["start"]), stamp(c["end"])
        lines = list(c["lines"])
        if n % 7 == 1:
            a = a[:-1]                                  # 2-digit milliseconds: 00:00:23,00
        if n % 7 == 2:
            a, b = a.replace(",", "."), b.replace(",", ".")  # dots instead of commas
        if n % 7 == 3:
            lines = [f"<i>{l}</i>" for l in lines]      # italics tags
        if n % 7 == 4:
            b = stamp(c["end"] + 1500)                  # overlaps the next cue
        if n % 7 == 5:
            lines = [l + "   " for l in lines]          # trailing spaces
        num = "" if n % 9 == 0 else (str(n + 1) if n % 11 == 0 else str(n))  # missing / wrong numbers
        block = "\n".join(([num] if num else []) + [f"{a} --> {b}"] + lines)
        out.append(block)
    return "\n\n\n".join(out) + "\n\n\n"                # extra blank lines


def sintel():
    d = ROOT / "sintel"
    print("Sintel")
    elements = screenplay_formats(d / "screenplay" / "sintel_clip.fountain")
    en = read_srt(SRC / "sintel_en.srt")  # the film's English subtitle track (extracted from the .mkv)
    clip = window(en, 60_000)
    write(d / "subtitles" / "sintel_en.srt", srt_text(clip))
    for lang, name, enc in (("fr", "sintel_fr.srt", "utf-8-sig"), ("nl", "sintel_nl.srt", "utf-8-sig"),
                            ("ru", "sintel_ru.srt", "utf-8-sig"), ("ja", "sintel_jp.srt", "utf-8-sig"),
                            ("ar", "sintel_ar.srt", "cp1256"), ("he", "sintel_he.srt", "cp1255")):
        write(d / "subtitles" / "translations" / f"sintel_{lang}.srt", srt_text(window(read_srt(SRC / name, enc), 60_000)))
    s = d / "stress"
    write(s / "01_wrong-language-fr-for-english-audio.srt", srt_text(window(read_srt(SRC / "sintel_fr.srt"), 60_000)))
    write(s / "02_not-utf8-as-published_ar.srt", srt_text(window(read_srt(SRC / "sintel_ar.srt", "cp1256"), 60_000), crlf=True), encoding="cp1256")
    write(s / "03_not-utf8-as-published_he.srt", srt_text(window(read_srt(SRC / "sintel_he.srt", "cp1255"), 60_000), crlf=True), encoding="cp1255")
    write(s / "04_bom-and-crlf_en.srt", srt_text(clip, crlf=True), bom=True)
    write(s / "05_film-timing-not-clip-timing_en.srt", srt_text([c for c in en if c["start"] < 360_000]))
    write(s / "06_speaker-names_en.srt", srt_text(label_speakers(clip, elements)))


def night_of_the_living_dead():
    d = ROOT / "night-of-the-living-dead"
    print("Night of the Living Dead")
    elements = screenplay_formats(d / "screenplay" / "night-of-the-living-dead_clip.fountain")
    segs = json.loads((d / "source" / "whisper-transcript.json").read_text())["segments"]
    # Our subtitles: Whisper's segments, a cut-off sentence joined to the line before it,
    # and two mishearings fixed (listed in the package's README).
    fixes = {"time chain": "time change", "You'd gotten up earlier": "You'd have gotten up earlier"}
    cues = []
    for s in segs:
        text = s["text"].strip()
        for a, b in fixes.items():
            text = text.replace(a, b)
        if cues and text[:1].islower():
            cues[-1]["lines"][0] += " " + text
            cues[-1]["end"] = round(s["end"] * 1000)
            continue
        cues.append({"start": round(s["start"] * 1000), "end": round(s["end"] * 1000), "lines": [text]})
    for c in cues:  # two lines of at most ~42 characters
        words, lines, cur = c["lines"][0].split(), [], ""
        for w in words:
            if len(cur) + len(w) + 1 > 42 and cur:
                lines.append(cur); cur = w
            else:
                cur = f"{cur} {w}".strip()
        lines.append(cur)
        c["lines"] = [" ".join(lines[:len(lines) // 2 or 1]), " ".join(lines[len(lines) // 2 or 1:])] if len(lines) > 2 else lines
        c["lines"] = [l for l in c["lines"] if l]
    # Whisper can time a one-word reply at 0.1 s: give every cue at least 0.8 s, never past the next cue.
    for c, nxt in zip(cues, cues[1:] + [None]):
        limit = nxt["start"] if nxt else CLIP_MS
        c["end"] = max(c["end"], min(c["start"] + 800, limit))
    write(d / "subtitles" / "night-of-the-living-dead_en.srt", srt_text(cues))
    s = d / "stress"
    write(s / "01_speaker-names_en.srt", srt_text(label_speakers(cues, elements)))
    asr = [{**c, "lines": [re.sub(r"[^\w' ]", "", " ".join(c["lines"])).lower()]} for c in cues]
    write(s / "02_machine-captions-no-punctuation_en.srt", srt_text(asr))
    # Timed at 24 fps but the film runs at 23.976: every cue drifts 0.1% later (0.3 s by the end).
    write(s / "03_drift-24-vs-23.976fps_en.srt", srt_text([{**c, "start": round(c["start"] * 1.001), "end": round(c["end"] * 1.001)} for c in cues]))
    write(s / "04_film-timing-not-clip-timing_en.srt", srt_text([{**c, "start": c["start"] + 135_000, "end": c["end"] + 135_000} for c in cues]))


if __name__ == "__main__":
    tears_of_steel()
    sintel()
    night_of_the_living_dead()
