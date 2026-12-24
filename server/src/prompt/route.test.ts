import { type WorkflowManifest, workflowManifestSchema } from "@comfy/shared";
import { describe, expect, it } from "vitest";
import { completion, json, startFakeLlm } from "../test/fakeLlm.js";
import {
  hasExplicitTerm,
  parseWorkflowId,
  type RoutableWorkflow,
  routeCandidates,
  routeWorkflow,
  workflowsForModel,
} from "./route.js";

const textParam = {
  id: "prompt",
  label: "Prompt",
  type: "text",
  default: "",
  target: { nodeId: "1", input: "text" },
};

function make(patch: Record<string, unknown>): RoutableWorkflow {
  const manifest: WorkflowManifest = workflowManifestSchema.parse({
    id: "w",
    name: "W",
    kind: "txt2img",
    useWhen: "anything",
    params: [textParam],
    ...patch,
  });
  return { manifest, available: true };
}

const ids = (list: readonly { id: string }[]): string[] => list.map((item) => item.id);
const query = { mode: "image", imageCount: 0, nsfwVisible: false } as const;

describe("routeCandidates", () => {
  const imageParam = {
    id: "ref",
    label: "Ref",
    type: "image",
    default: null,
    required: true,
    target: { nodeId: "2", input: "image" },
  };

  it("keeps ready, full-quality, routable workflows of the right mode", () => {
    const workflows = [
      make({ id: "photo" }),
      make({ id: "draft", draftOf: "photo" }),
      make({ id: "no-line", useWhen: undefined }),
      make({ id: "video", kind: "t2v" }),
      { ...make({ id: "down" }), available: false },
    ];
    expect(ids(routeCandidates(workflows, query))).toEqual(["photo"]);
    expect(ids(routeCandidates(workflows, { ...query, mode: "video" }))).toEqual(["video"]);
  });

  it("hides NSFW workflows unless NSFW is on", () => {
    const workflows = [make({ id: "safe" }), make({ id: "spicy", nsfw: true })];
    expect(ids(routeCandidates(workflows, query))).toEqual(["safe"]);
    expect(ids(routeCandidates(workflows, { ...query, nsfwVisible: true }))).toEqual([
      "safe",
      "spicy",
    ]);
  });

  it("matches the number of attached pictures to what a workflow takes", () => {
    const workflows = [
      make({ id: "text-only" }),
      make({ id: "edit", kind: "img2img", params: [textParam, imageParam] }),
    ];
    expect(ids(routeCandidates(workflows, query))).toEqual(["text-only"]);
    expect(ids(routeCandidates(workflows, { ...query, imageCount: 1 }))).toEqual(["edit"]);
    expect(ids(routeCandidates(workflows, { ...query, imageCount: 2 }))).toEqual([]);
  });

  it("offers an upscaler with a routing line for one picture, after the prompt workflows", () => {
    const workflows = [
      make({ id: "up", kind: "upscale", params: [imageParam] }),
      make({ id: "edit", kind: "img2img", params: [textParam, imageParam] }),
    ];
    expect(ids(routeCandidates(workflows, { ...query, imageCount: 1 }))).toEqual(["edit", "up"]);
    expect(ids(routeCandidates(workflows, query))).toEqual([]);
  });
});

describe("workflowsForModel", () => {
  it("shows only the id and the routing line", () => {
    const shown = workflowsForModel([
      make({ id: "photo", useWhen: "photographs", nsfw: true }).manifest,
    ]);
    expect(shown).toEqual([{ id: "photo", useWhen: "photographs" }]);
  });
});

describe("parseWorkflowId", () => {
  const allowed = new Set(["alpha", "beta", "beta-nsfw"]);

  it("reads the JSON answer, fenced or not, and ignores thinking", () => {
    expect(parseWorkflowId('{"workflow":"alpha"}', allowed)).toBe("alpha");
    expect(parseWorkflowId('```json\n{"workflow": "Alpha"}\n```', allowed)).toBe("alpha");
    expect(parseWorkflowId('<think>beta?</think>{"workflow":"alpha"}', allowed)).toBe("alpha");
  });

  it("accepts a bare id and exact matches only", () => {
    expect(parseWorkflowId('"beta-nsfw"', allowed)).toBe("beta-nsfw");
    expect(parseWorkflowId("beta", allowed)).toBe("beta");
    expect(parseWorkflowId("I would use alpha here", allowed)).toBeUndefined();
  });

  it("rejects ids that are not allowed and broken JSON", () => {
    expect(parseWorkflowId('{"workflow":"gamma"}', allowed)).toBeUndefined();
    expect(parseWorkflowId('{"workflow":', allowed)).toBeUndefined();
    expect(parseWorkflowId("", allowed)).toBeUndefined();
  });
});

describe("hasExplicitTerm", () => {
  it("finds explicit words, not ordinary beach photos", () => {
    expect(hasExplicitTerm("a nude woman on a bed, photo")).toBe(true);
    expect(hasExplicitTerm("NSFW portrait")).toBe(true);
    expect(hasExplicitTerm("a woman in a bikini on a beach, photo")).toBe(false);
    expect(hasExplicitTerm("a cat")).toBe(false);
    expect(hasExplicitTerm("the cumbria hills")).toBe(false);
    expect(hasExplicitTerm("she is masturbating")).toBe(true);
  });
});

it("tells the model how many pictures were attached", async () => {
  const fake = await startFakeLlm(json(200, completion('{"workflow":"w"}')));
  const llm = { url: fake.url, model: "test-model", timeoutMs: 5_000 };
  const candidates = [make({}).manifest];
  await routeWorkflow(llm, "swap them", candidates, new AbortController().signal, 2);
  const messages = fake.calls[0]?.body.messages as { content: string }[];
  expect(messages[0]?.content).toContain("attached this many pictures: 2");
  await fake.close();
});
