import type { PromptGuide } from "./guides.js";
import { hasExplicitTerm } from "./route.js";

/** A prompt this long is already detailed: rewriting it only makes it worse. */
const DETAILED_WORDS = 60;
const MAX_VIDEO_WORDS = 450;

const HEADERS = [
  "integrated_multimodal_description:",
  "overall_soundscape:",
  "non_diegetic_music:",
] as const;

const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** Whether the prompt should be left alone: already detailed, or (video) already in the output format. */
export function shouldSkip(guide: PromptGuide, input: string): boolean {
  if (wordCount(input) >= DETAILED_WORDS) return true;
  return guide === "video-shots" && /\[Shot 1\]|integrated_multimodal_description/.test(input);
}

/** At most `maxWords` words, cut at the last sentence end inside the limit (or at the limit). */
export function capImage(text: string, maxWords = 150): string {
  const words = [...text.matchAll(/\S+/g)];
  const last = words[maxWords - 1];
  if (words.length <= maxWords || !last) return text;
  const within = text.slice(0, last.index + last[0].length);
  const sentences = [...within.matchAll(/[.!?]["')”’]*(?=\s|$)/g)];
  const end = sentences.at(-1);
  return (end ? within.slice(0, end.index + end[0].length) : within).trim();
}

/**
 * Appends trigger phrases the model dropped or mangled. An image prompt takes them at the end; a
 * video prompt on its style line (the first line after the description header).
 */
export function ensurePhrases(
  text: string,
  phrases: readonly string[],
  guide: PromptGuide,
): string {
  const missing = phrases.filter((phrase) => !text.includes(phrase));
  if (missing.length === 0) return text;
  const list = missing.join(", ");
  if (guide === "krea2") {
    return `${text.trimEnd()}${/[.!?]$/.test(text.trimEnd()) ? " " : ". "}${list}.`;
  }
  const header = HEADERS[0];
  const at = text.indexOf(header);
  if (at === -1) return text;
  const bodyStart = at + header.length;
  const rest = text.slice(bodyStart);
  const lead = /^\s*/.exec(rest)?.[0] ?? "";
  const lineStart = bodyStart + lead.length;
  const lineEnd = text.indexOf("\n", lineStart);
  const line = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd);
  if (line.startsWith("[Shot")) {
    return `${text.slice(0, lineStart)}${list}.\n${text.slice(lineStart)}`;
  }
  const style = line.trimEnd().replace(/[.,;:]+$/, "");
  return `${text.slice(0, lineStart)}${style}, ${list}.${lineEnd === -1 ? "" : text.slice(lineEnd)}`;
}

const QUOTE = /["“]([^"“”]+)["”]/g;

const COLOURS = new Set([
  "red",
  "blue",
  "green",
  "gold",
  "silver",
  "black",
  "white",
  "yellow",
  "orange",
  "purple",
  "pink",
  "brown",
  "grey",
]);
const COLOUR_SPELLING: Record<string, string> = { golden: "gold", gray: "grey" };

const coloursIn = (text: string): Set<string> => {
  const found = new Set<string>();
  for (const [word] of text.toLowerCase().matchAll(/[a-z]+/g)) {
    const colour = COLOUR_SPELLING[word] ?? word;
    if (COLOURS.has(colour)) found.add(colour);
  }
  return found;
};

/** Capitalised words that are not the first word of a sentence: probably names. */
function namesIn(text: string): string[] {
  const names: string[] = [];
  for (const match of text.matchAll(/\p{Lu}[\p{L}\p{N}-]*/gu)) {
    const before = text.slice(0, match.index);
    if (
      match[0] === "I" ||
      coloursIn(match[0]).size > 0 ||
      /(^|[.!?]["')”’]*\s+|\n\s*)$/.test(before)
    )
      continue;
    names.push(match[0]);
  }
  return names;
}

/** Whether the rewrite kept the quoted text, the names and the colours the person wrote. */
export function keepsNames(input: string, output: string): boolean {
  for (const [, quoted] of input.matchAll(QUOTE)) {
    if (quoted && !output.includes(quoted)) return false;
  }
  if (!namesIn(input).every((name) => output.includes(name))) return false;
  const kept = coloursIn(output);
  return [...coloursIn(input)].every((colour) => kept.has(colour));
}

/** Whether the rewrite brought in an explicit word the person did not write. */
export const addsExplicitTerms = (input: string, output: string): boolean =>
  hasExplicitTerm(output) && !hasExplicitTerm(input);

export type VideoCheck = { ok: true; text: string } | { ok: false; reason: string };

const fail = (reason: string): VideoCheck => ({ ok: false, reason });
const LATIN_ONLY = /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]*$/u;

/** Languages written in Latin script: a tag naming one of these is believed, not repaired. */
const LATIN_LANGUAGES = new Set([
  "english",
  "spanish",
  "french",
  "german",
  "italian",
  "portuguese",
  "dutch",
  "swedish",
  "norwegian",
  "danish",
  "finnish",
  "polish",
  "czech",
  "turkish",
  "indonesian",
  "vietnamese",
]);

/**
 * `<d>[Xyz] text</d>` and `<d>xx>text</d>` become `[English]` when the text is Latin script and the
 * tag does not name a Latin-script language (the models turned English lines into `[Japanese]`).
 */
function repairSpeech(text: string): string {
  return text.replace(
    /<d>\s*(?:\[([^\]]*)\]|([A-Za-z]{2,10})>)\s*([\s\S]*?)<\/d>/g,
    (whole, bracketed: string | undefined, bare: string | undefined, spoken: string) => {
      const tag = (bracketed ?? bare ?? "").trim().toLowerCase();
      return LATIN_ONLY.test(spoken) && !LATIN_LANGUAGES.has(tag)
        ? `<d>[English] ${spoken.trim()}</d>`
        : whole;
    },
  );
}

/**
 * Checks a rewritten video prompt against the output format, the video's length and the person's
 * quoted lines, and repairs the cheap things (text before the first section, the language tag).
 */
export function validateVideo(output: string, input: string, durationSeconds: number): VideoCheck {
  const start = output.indexOf(HEADERS[0]);
  if (start === -1) return fail("missing sections");
  // The models sometimes emphasise a sound as *thud*; the video model should not read asterisks.
  const text = repairSpeech(output.slice(start).replace(/\*+/g, "").trim());
  const at = HEADERS.map((header) => text.indexOf(header));
  if (at.some((index, i) => index === -1 || (i > 0 && index < (at[i - 1] ?? 0)))) {
    return fail("sections missing or out of order");
  }
  if (wordCount(text) > MAX_VIDEO_WORDS) return fail("too long");

  const description = text.slice(0, at[1]);
  const shots = [...description.matchAll(/\[Shot (\d+)\]/g)].map((m) => Number(m[1]));
  if (shots.length === 0 || shots.some((shot, i) => shot !== i + 1)) {
    return fail("shots missing or out of order");
  }

  let previous = 0;
  for (const [, min, sec, ms] of description.matchAll(/At (\d{2}):(\d{2})\.(\d{3})/g)) {
    const seconds = Number(min) * 60 + Number(sec) + Number(ms) / 1000;
    if (seconds <= previous || seconds >= durationSeconds) return fail("bad timestamps");
    previous = seconds;
  }

  for (const [, quoted] of input.matchAll(QUOTE)) {
    if (quoted && !text.includes(quoted)) return fail("a quoted line was changed");
  }
  return { ok: true, text };
}
