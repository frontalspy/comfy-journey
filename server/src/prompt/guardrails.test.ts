import { describe, expect, it } from "vitest";
import {
  addsExplicitTerms,
  capImage,
  ensurePhrases,
  keepsNames,
  shouldSkip,
  validateVideo,
} from "./guardrails.js";

const words = (n: number): string => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");

describe("shouldSkip", () => {
  it("skips at 60 words, not at 59", () => {
    expect(shouldSkip("krea2", words(60))).toBe(true);
    expect(shouldSkip("krea2", words(59))).toBe(false);
  });

  it("skips a video prompt already in the output format", () => {
    expect(shouldSkip("video-shots", "[Shot 1] a baker")).toBe(true);
    expect(shouldSkip("video-shots", "integrated_multimodal_description: x")).toBe(true);
    expect(shouldSkip("krea2", "[Shot 1] a baker")).toBe(false);
  });
});

describe("capImage", () => {
  it("leaves a short text alone", () => {
    expect(capImage("One. Two.", 5)).toBe("One. Two.");
  });

  it("cuts at the last sentence end within the limit", () => {
    expect(capImage("One two three. Four five six. Seven eight nine.", 7)).toBe(
      "One two three. Four five six.",
    );
  });

  it("cuts at the word limit when there is no sentence end", () => {
    expect(capImage("one two three four five", 3)).toBe("one two three");
  });
});

describe("ensurePhrases", () => {
  it("returns the text when every phrase is present", () => {
    expect(ensurePhrases("a cat, alpha_look.", ["alpha_look"], "krea2")).toBe("a cat, alpha_look.");
  });

  it("appends a missing or mangled phrase at the end of an image prompt", () => {
    expect(ensurePhrases("A cat, cy_look.", ["zy_look"], "krea2")).toBe("A cat, cy_look. zy_look.");
    expect(ensurePhrases("A cat", ["x_one", "x_two"], "krea2")).toBe("A cat. x_one, x_two.");
  });

  it("puts a missing phrase on the style line of a video prompt", () => {
    const text =
      "integrated_multimodal_description:\nWarm style.\n[Shot 1] A baker.\n\noverall_soundscape:\nx";
    expect(ensurePhrases(text, ["alpha_look"], "video-shots")).toBe(
      "integrated_multimodal_description:\nWarm style, alpha_look.\n[Shot 1] A baker.\n\noverall_soundscape:\nx",
    );
  });

  it("adds a style line when the description starts with a shot", () => {
    const text = "integrated_multimodal_description:\n[Shot 1] A baker.";
    expect(ensurePhrases(text, ["alpha_look"], "video-shots")).toBe(
      "integrated_multimodal_description:\nalpha_look.\n[Shot 1] A baker.",
    );
  });
});

describe("keepsNames", () => {
  it("requires quoted text verbatim", () => {
    expect(keepsNames('a sign saying "Open Late"', "a sign that says Open Late")).toBe(true);
    expect(keepsNames('a sign saying "Open Late"', "a sign that says open late")).toBe(false);
  });

  it("requires capitalised words that do not start a sentence", () => {
    expect(keepsNames("Dancing with Anna in Paris", "A dancer with Anna in Paris")).toBe(true);
    expect(keepsNames("Dancing with Anna in Paris", "A dancer in Paris")).toBe(false);
  });

  it("ignores a capitalised first word of a sentence", () => {
    expect(keepsNames("Dancing in a hall. Slowly.", "a hall with a dancer")).toBe(true);
  });

  it("requires colour words, case-insensitively and with gold for golden", () => {
    expect(keepsNames("a Blue door", "a door painted blue")).toBe(true);
    expect(keepsNames("a blue door", "a door painted teal")).toBe(false);
    expect(keepsNames("a gold ring", "a golden ring")).toBe(true);
  });
});

describe("addsExplicitTerms", () => {
  it("flags an explicit word the input lacked", () => {
    expect(addsExplicitTerms("a woman on a beach", "a naked woman on a beach")).toBe(true);
  });

  it("allows one the person wrote, and clean output", () => {
    expect(addsExplicitTerms("a naked woman", "a naked woman on a beach")).toBe(false);
    expect(addsExplicitTerms("a woman", "a woman on a beach")).toBe(false);
  });
});

const VIDEO = `integrated_multimodal_description:
Warm style.
[Shot 1] A baker says, <d>[English] Still warm.</d>
[Shot 2] At 00:03.000, the camera cuts to the crust.

overall_soundscape:
A bell.

non_diegetic_music:
Soft guitar.`;
const INPUT = 'a baker says "Still warm."';

describe("validateVideo", () => {
  it("accepts a well-formed prompt", () => {
    expect(validateVideo(VIDEO, INPUT, 5)).toEqual({ ok: true, text: VIDEO });
  });

  it("drops text before the first section", () => {
    expect(validateVideo(`Here you go:\n${VIDEO}`, INPUT, 5)).toEqual({ ok: true, text: VIDEO });
  });

  it("rejects a missing section", () => {
    const missing = VIDEO.replace("non_diegetic_music:", "music:");
    expect(validateVideo(missing, INPUT, 5)).toMatchObject({ ok: false });
  });

  it("rejects sections out of order", () => {
    const swapped = VIDEO.replace("overall_soundscape:", "TMP:")
      .replace("non_diegetic_music:", "overall_soundscape:")
      .replace("TMP:", "non_diegetic_music:");
    expect(validateVideo(swapped, INPUT, 5)).toMatchObject({ ok: false });
  });

  it("rejects a prompt without [Shot 1] first", () => {
    expect(validateVideo(VIDEO.replace("[Shot 1]", "[Shot 2]"), INPUT, 5)).toMatchObject({
      ok: false,
    });
    expect(validateVideo(VIDEO.replace("[Shot 2]", "[Shot 3]"), INPUT, 5)).toMatchObject({
      ok: false,
    });
  });

  it("rejects timestamps that are not inside the duration", () => {
    expect(validateVideo(VIDEO, INPUT, 3)).toMatchObject({ ok: false });
    expect(validateVideo(VIDEO.replace("At 00:03.000", "At 00:00.000"), INPUT, 5)).toMatchObject({
      ok: false,
    });
  });

  it("rejects timestamps that do not increase", () => {
    const text = VIDEO.replace(
      "[Shot 2] At 00:03.000, the camera cuts to the crust.",
      "[Shot 2] At 00:03.000, a. [Shot 3] At 00:02.000, b.",
    );
    expect(validateVideo(text, INPUT, 5)).toMatchObject({ ok: false });
  });

  it("rejects a changed quoted line", () => {
    expect(validateVideo(VIDEO.replace("Still warm.", "Fresh bread."), INPUT, 5)).toMatchObject({
      ok: false,
    });
  });

  it("repairs a wrong language tag on Latin text", () => {
    const wrong = VIDEO.replace("<d>[English] Still", "<d>[Japanese] Still");
    expect(validateVideo(wrong, INPUT, 5)).toEqual({ ok: true, text: VIDEO });
    const broken = VIDEO.replace("<d>[English] Still", "<d>xx>Still");
    expect(validateVideo(broken, INPUT, 5)).toEqual({ ok: true, text: VIDEO });
  });

  it("strips markdown emphasis from the output", () => {
    const text = VIDEO.replace("A bell.", "A *thud* and a bell.");
    const result = validateVideo(text, INPUT, 5);
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.text).toContain("A thud and a bell.");
  });

  it("keeps a tag that names another Latin-script language", () => {
    const text = VIDEO.replace(
      "<d>[English] Still warm.</d>",
      "<d>[Spanish] Todavia caliente.</d>",
    );
    expect(validateVideo(text, "a baker", 5)).toMatchObject({
      ok: true,
      text: expect.stringContaining("<d>[Spanish] Todavia caliente.</d>"),
    });
  });

  it("does not repair a tag on non-Latin text", () => {
    const text = VIDEO.replace("<d>[English] Still warm.</d>", "<d>[Japanese] あたたかい</d>");
    expect(validateVideo(text, "a baker", 5)).toMatchObject({
      ok: true,
      text: expect.stringContaining("<d>[Japanese] あたたかい</d>"),
    });
  });

  it("rejects output over 450 words", () => {
    expect(validateVideo(`${VIDEO} ${words(450)}`, INPUT, 5)).toMatchObject({ ok: false });
  });
});
