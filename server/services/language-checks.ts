/**
 * Language checks for audio description text. They only ever REPORT; they
 * never change text (see CLAUDE.md). Shared by the Netflix checker and the
 * professional validation rules so the two cannot disagree.
 *
 * Every check matches whole words only, so "orange" is not "ran", "hello" is
 * not "hell", and "red", "bed" or "hundred" are not past-tense verbs.
 */

/**
 * Past-tense verbs common in audio description, with the present tense to
 * suggest. Deliberately left out: words that are also everyday adjectives or
 * directions in description ("dressed", "tired", "covered", "crowded",
 * "named", "painted", "pointed", "closed", "raised", "lowered", "lost", "left", "lit", "set", "read", "cut", "shut", "hurt").
 */
const PAST_TO_PRESENT: Record<string, string> = {
  walked: "walks", ran: "runs", looked: "looks", turned: "turns", smiled: "smiles",
  frowned: "frowns", jumped: "jumps", moved: "moves", stood: "stands", sat: "sits",
  went: "goes", came: "comes", took: "takes", gave: "gives", saw: "sees",
  grabbed: "grabs", opened: "opens", pushed: "pushes", pulled: "pulls",
  picked: "picks", dropped: "drops", threw: "throws", caught: "catches", held: "holds",
  stared: "stares", glanced: "glances", nodded: "nods", shook: "shakes", laughed: "laughs",
  cried: "cries", screamed: "screams", shouted: "shouts", whispered: "whispers", kissed: "kisses",
  hugged: "hugs", reached: "reaches", entered: "enters", exited: "exits", climbed: "climbs",
  fell: "falls", rose: "rises", knelt: "kneels", leaned: "leans", stepped: "steps",
  rushed: "rushes", hurried: "hurries", strode: "strides", crept: "creeps", drove: "drives",
  wrote: "writes", ate: "eats", drank: "drinks", slept: "sleeps", woke: "wakes",
  began: "begins", ended: "ends", started: "starts", stopped: "stops", waited: "waits",
  watched: "watches", noticed: "notices", appeared: "appears", disappeared: "disappears",
  arrived: "arrives", hid: "hides", found: "finds", struck: "strikes",
  slammed: "slams", knocked: "knocks", waved: "waves", lifted: "lifts", placed: "places", handed: "hands", touched: "touches",
  was: "is", were: "are",
};

export interface PastTenseHit {
  word: string;
  suggestion: string;
}

function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z]+/g) ?? [];
}

/** Past-tense verbs found, each with a present-tense suggestion. */
export function findPastTense(text: string): PastTenseHit[] {
  const seen = new Set<string>();
  const hits: PastTenseHit[] = [];
  for (const w of words(text)) {
    const suggestion = PAST_TO_PRESENT[w];
    if (suggestion && !seen.has(w)) {
      seen.add(w);
      hits.push({ word: w, suggestion });
    }
  }
  return hits;
}

/**
 * Passive voice with a named agent ("the door is opened by Tom"). A bare
 * participle ("the door is closed", "she is dressed in red") usually
 * describes a state, which is fine in description, so it is not flagged.
 */
export function findPassiveWithAgent(text: string): string | null {
  const m = text.match(/\b(?:is|are|was|were|being|been)\s+[a-z]+(?:ed|en)\s+by\b/i);
  return m ? m[0] : null;
}

const STRONG_LANGUAGE = ["damn", "hell", "shit", "fuck", "fucking", "bitch", "ass", "asshole", "bastard", "crap"];

/** Strong-language words found (whole words only). */
export function findStrongLanguage(text: string): string[] {
  const found = new Set(words(text).filter((w) => STRONG_LANGUAGE.includes(w)));
  return Array.from(found);
}

const SUBJECTIVE = ["beautiful", "ugly", "amazing", "terrible", "wonderful", "awful", "gorgeous", "hideous", "fantastic", "horrible", "lovely", "disgusting"];

/** Judgement words (whole words only, so "lawful" is not "awful"). */
export function findSubjectiveWords(text: string): string[] {
  return Array.from(new Set(words(text).filter((w) => SUBJECTIVE.includes(w))));
}

/**
 * The first run of `minWords` or more consecutive words that also appears in
 * the dialogue, or null. Whole words, case and punctuation ignored.
 */
export function findRepeatedPhrase(text: string, dialogue: string[], minWords = 4): string | null {
  const ad = words(text);
  const spoken = ` ${dialogue.map((d) => words(d).join(" ")).join(" | ")} `;
  for (let i = 0; i + minWords <= ad.length; i++) {
    const phrase = ad.slice(i, i + minWords).join(" ");
    if (spoken.includes(` ${phrase} `)) return phrase;
  }
  return null;
}

/** Adverb-heavy phrases with a stronger single verb to suggest. */
const WEAK_TO_STRONG: Array<[RegExp, string, string]> = [
  [/\bwalks quickly\b/i, "walks quickly", "strides"],
  [/\bmoves slowly\b/i, "moves slowly", "ambles"],
  [/\blooks angrily\b/i, "looks angrily", "glares"],
  [/\bsmiles broadly\b/i, "smiles broadly", "grins"],
  [/\bwalks with difficulty\b/i, "walks with difficulty", "hobbles"],
  [/\bspeaks quietly\b/i, "speaks quietly", "whispers"],
  [/\bspeaks loudly\b/i, "speaks loudly", "shouts"],
];

export function findWeakVerbs(text: string): Array<{ phrase: string; suggestion: string }> {
  return WEAK_TO_STRONG.filter(([re]) => re.test(text)).map(([, phrase, suggestion]) => ({ phrase, suggestion }));
}

/** Identity-first phrases where person-first language is preferred. */
export function findIdentityFirst(text: string): string | null {
  const m = text.match(/\b(?:one-legged|disabled|blind|deaf)\s+(?:person|people|man|men|woman|women|character|child|children|boy|girl)\b/i);
  return m ? m[0] : null;
}
