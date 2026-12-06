import { classify, baseKey, nameScore, matchToVideo } from "@shared/ingest";

const SRT = "1\n10:36:30,360 --> 10:36:38,118\n♪ ♪\n\n2\n10:36:38,201 --> 10:36:41,079\nTHE CONDUCTOR: Hey, guys,\n";

describe("sorting dropped files", () => {
  it("knows videos, captions, screenplays and the rest", () => {
    expect(classify({ name: "gamb.mp4", size: 1 }).role).toBe("video");
    expect(classify({ name: "Interview.MOV", size: 1 }).role).toBe("video");
    expect(classify({ name: "mix.wav", size: 1 }).role).toBe("audio");
    expect(classify({ name: "gamb.srt", size: 1, head: SRT })).toMatchObject({ role: "captions", cues: 2 });
    expect(classify({ name: "Script Pages The Gambit.pdf", size: 1 }).role).toBe("screenplay");
    expect(classify({ name: "notes.txt", size: 1, head: "Call Bob about the mix." }).role).toBe("unknown");
    expect(classify({ name: "gamb.vtt", size: 1, head: "WEBVTT\n\n00:00.000 --> 00:01.000\nHi" })).toMatchObject({ role: "captions", why: "vtt", cues: 1 });
    expect(classify({ name: "cover.jpg", size: 1 }).role).toBe("unknown");
  });

  it("reads a Premiere text export (no SRT arrows) as captions", () => {
    expect(classify({ name: "tog.txt", size: 1, head: "00;28;12;06 - 00;28;16;03\nPastor\nLet's pray.\n" }).role).toBe("captions");
  });
});

describe("matching supporting files to a video", () => {
  it("ignores version, language and caption words in names", () => {
    expect(baseKey("Gamb_Rec709_HD_v2.mp4")).toBe(baseKey("gamb_rec709_hd.en.srt"));
    expect(baseKey("show_ep01_final_SDH.srt")).toBe("showep01");
    expect(baseKey("show_ep01_en_v3.srt")).toBe("showep01");
    expect(nameScore("show_ep01.mp4", "show_ep02.srt")).toBeLessThan(0.95);
  });

  it("one video: everything goes to it, saying why", () => {
    expect(matchToVideo("gamb_rec709_hd_2ch_h264_20261125.srt", ["gamb_rec709_hd_2ch_h264_20261125.mp4"])).toEqual({ video: 0, why: "sameName" });
    expect(matchToVideo("captions.srt", ["gamb.mp4"])).toEqual({ video: 0, why: "onlyVideo" });
  });

  it("several videos: the clear name match wins, otherwise the user chooses", () => {
    const videos = ["show_ep01.mp4", "show_ep02.mp4"];
    expect(matchToVideo("show_ep02_en.srt", videos).video).toBe(1);
    expect(matchToVideo("captions.srt", videos).video).toBeNull();
  });
});
