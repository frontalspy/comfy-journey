import { describe, expect, it } from "vitest";
import { GUIDE_SETTINGS, systemPromptFor } from "./guides.js";

describe("systemPromptFor krea2", () => {
  it("uses a photograph when the workflow gives no medium", () => {
    expect(systemPromptFor("krea2", { phrases: [] })).toContain("use: a photograph.");
  });

  it("uses the workflow's medium", () => {
    expect(systemPromptFor("krea2", { medium: "an anime still", phrases: [] })).toContain(
      "use: an anime still.",
    );
  });

  it("lists trigger phrases only when there are some", () => {
    expect(systemPromptFor("krea2", { phrases: [] })).not.toContain("Include these phrases");
    expect(systemPromptFor("krea2", { phrases: ["alpha_look", "beta"] })).toContain(
      "Include these phrases verbatim: alpha_look, beta.",
    );
  });
});

describe("systemPromptFor video-shots", () => {
  it("states the duration", () => {
    expect(systemPromptFor("video-shots", { durationSeconds: 8, phrases: [] })).toContain(
      "exactly 8 seconds long",
    );
  });

  it("asks for trigger phrases on the style line only when there are some", () => {
    expect(systemPromptFor("video-shots", { durationSeconds: 5, phrases: [] })).not.toContain(
      "verbatim in the visual style line",
    );
    expect(
      systemPromptFor("video-shots", { durationSeconds: 5, phrases: ["alpha_look"] }),
    ).toContain("verbatim in the visual style line: alpha_look.");
  });
});

it("has the tuned call settings per guide", () => {
  expect(GUIDE_SETTINGS.krea2).toEqual({ temperature: 0.4, maxTokens: 400, timeoutMs: 30_000 });
  expect(GUIDE_SETTINGS["video-shots"]).toEqual({
    temperature: 0.3,
    maxTokens: 1000,
    timeoutMs: 60_000,
  });
});
