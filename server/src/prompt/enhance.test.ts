import { type WorkflowManifest, workflowManifestSchema } from "@comfy/shared";
import { afterEach, describe, expect, it } from "vitest";
import type { LlmConfig } from "../config.js";
import { completion, type FakeLlm, json, startFakeLlm } from "../test/fakeLlm.js";
import { cleanSuggestion, enhanceForWorkflow } from "./enhance.js";

let fake: FakeLlm | undefined;
afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

const target = { nodeId: "1", input: "x" };
const textParam = { id: "prompt", label: "Prompt", type: "text", default: "", target };
const modifiersParam = {
  id: "loras",
  label: "LoRAs",
  type: "modifiers",
  maxCount: 3,
  strength: { min: 0, max: 1, step: 0.1, default: 0.8 },
  choices: [
    {
      value: "alpha",
      label: "Alpha",
      file: "alpha.safetensors",
      triggerWords: ["alpha_look", "alpha_extra"],
      tips: "Put alpha_extra on the last beat.",
    },
  ],
  chain: {
    model: { from: ["2", 0], consumers: [target] },
    clip: { from: ["2", 1], consumers: [target] },
  },
};

function manifest(patch: Record<string, unknown>): WorkflowManifest {
  return workflowManifestSchema.parse({
    id: "alpha",
    name: "Alpha",
    kind: "txt2img",
    params: [textParam, modifiersParam],
    promptGuide: { guide: "krea2" },
    ...patch,
  });
}

const video = manifest({
  kind: "t2v",
  promptGuide: { guide: "video-shots", durationParam: "seconds" },
  params: [
    textParam,
    { id: "seconds", label: "Seconds", type: "int", default: 5, min: 1, max: 15, target },
  ],
});

async function llmAnswering(content: string, extra: Partial<LlmConfig> = {}): Promise<LlmConfig> {
  fake = await startFakeLlm(json(200, completion(content)));
  return { url: fake.url, model: "base-model", timeoutMs: 5_000, ...extra };
}

/** The system prompt of the first request the fake model received. */
const systemSent = (): string | undefined =>
  (fake?.calls[0]?.body.messages as { content: string }[] | undefined)?.[0]?.content;

const never = new AbortController().signal;
const run = (llm: LlmConfig, m: WorkflowManifest, prompt: string, values = {}) =>
  enhanceForWorkflow(llm, { manifest: m, prompt, values }, never);

describe("cleanSuggestion", () => {
  it("strips code fences", () => {
    expect(cleanSuggestion("```text\nA fox.\n```")).toBe("A fox.");
  });
});

describe("enhanceForWorkflow", () => {
  it("leaves a workflow without a guide alone", async () => {
    const llm = await llmAnswering("x");
    const plain = manifest({ promptGuide: undefined });
    expect(await run(llm, plain, "a fox")).toEqual({
      prompt: "a fox",
      changed: false,
      reason: "no guide",
    });
    expect(fake?.calls).toHaveLength(0);
  });

  it("rewrites a long prompt without cutting it short", async () => {
    const long = Array.from({ length: 200 }, (_, i) => `w${i}`).join(" ");
    const llm = await llmAnswering(long);
    expect(await run(llm, manifest({}), long)).toEqual({ prompt: long, changed: true });
    expect(fake?.calls[0]?.body).toMatchObject({ max_tokens: 600 });
  });

  it("rewrites with the image model and the guide's settings", async () => {
    const llm = await llmAnswering("A photograph of a fox in snow.", {
      imageEnhanceModel: "image-model",
      videoEnhanceModel: "video-model",
    });
    expect(await run(llm, manifest({}), "a fox")).toEqual({
      prompt: "A photograph of a fox in snow.",
      changed: true,
    });
    expect(fake?.calls[0]?.body).toMatchObject({
      model: "image-model",
      temperature: 0.4,
      max_tokens: 400,
    });
  });

  it("falls back to the base model", async () => {
    const llm = await llmAnswering("A photograph of a fox in snow.");
    await run(llm, manifest({}), "a fox");
    expect(fake?.calls[0]?.body.model).toBe("base-model");
  });

  it("returns the original when the rewrite drops a name", async () => {
    const llm = await llmAnswering("A photograph of a fox in snow.");
    expect(await run(llm, manifest({}), "a fox beside Anna")).toMatchObject({
      prompt: "a fox beside Anna",
      changed: false,
    });
  });

  it("returns the original when the rewrite adds an explicit word, unless the workflow is nsfw", async () => {
    const llm = await llmAnswering("A naked fox.");
    expect(await run(llm, manifest({}), "a fox")).toMatchObject({
      prompt: "a fox",
      changed: false,
      reason: "added explicit words",
    });
    expect(await run(llm, manifest({ nsfw: true }), "a fox")).toMatchObject({ changed: true });
  });

  it("appends the chosen LoRA's trigger word, and other trigger words the prompt uses", async () => {
    const llm = await llmAnswering("A photograph of a fox.");
    const values = { loras: [{ id: "alpha", strength: 0.8 }] };
    const first = await run(llm, manifest({}), "a fox", values);
    expect(first.prompt).toBe("A photograph of a fox. alpha_look.");
    expect(systemSent()).toContain("Include these phrases verbatim: alpha_look.");

    const second = await run(llm, manifest({}), "a fox alpha_extra", values);
    expect(second.prompt).toContain("alpha_look, alpha_extra");
  });

  it("gives the writer the chosen LoRA's trigger words and tip, and nothing without one", async () => {
    const llm = await llmAnswering("x");
    const withLoras = manifest({
      kind: "t2v",
      promptGuide: { guide: "video-shots" },
    });
    const userSent = (call: number): string | undefined =>
      (fake?.calls[call]?.body.messages as { content: string }[] | undefined)?.[1]?.content;

    await run(llm, withLoras, "a fight", { loras: [{ id: "alpha", strength: 0.8 }] });
    expect(userSent(0)).toMatch(/^a fight\n\n\(Writer's notes/);
    expect(userSent(0)).toContain(
      "- Alpha. Trigger words: alpha_look, alpha_extra. Tip: Put alpha_extra on the last beat.",
    );

    await run(llm, withLoras, "a fight", { loras: [] });
    expect(userSent(1)).toBe("a fight");
  });

  it("uses the video model and the form's duration for a video guide", async () => {
    const answer = `integrated_multimodal_description:
Warm style.
[Shot 1] A fox runs.
[Shot 2] At 00:06.000, it stops.

overall_soundscape:
Wind.

non_diegetic_music:
N/A`;
    const llm = await llmAnswering(answer, { videoEnhanceModel: "video-model" });
    const result = await run(llm, video, "a fox runs", { seconds: 8 });
    expect(result).toEqual({ prompt: answer, changed: true });
    expect(fake?.calls[0]?.body).toMatchObject({
      model: "video-model",
      temperature: 0.3,
      max_tokens: 1000,
    });
    expect(systemSent()).toContain("exactly 8 seconds long");
  });

  it("falls back to the duration param's default, and rejects timestamps beyond it", async () => {
    const answer = `integrated_multimodal_description:
Warm style.
[Shot 1] A fox runs.
[Shot 2] At 00:06.000, it stops.

overall_soundscape:
Wind.

non_diegetic_music:
N/A`;
    const llm = await llmAnswering(answer);
    const result = await run(llm, video, "a fox runs");
    expect(result).toMatchObject({ prompt: "a fox runs", changed: false });
    expect(systemSent()).toContain("exactly 5 seconds long");
  });
});
