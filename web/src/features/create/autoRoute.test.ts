import type { PublicWorkflow } from "@comfy/shared";
import { describe, expect, it } from "vitest";
import { exampleWorkflow } from "../../test/fixtures";
import { applyRoute, routedWorkflow } from "./autoRoute";

const loras = {
  id: "loras",
  label: "LoRAs",
  type: "modifiers" as const,
  advanced: false,
  default: [],
  maxCount: 2,
  strength: { min: 0, max: 1.5, step: 0.05, default: 0.8 },
  choices: [
    { value: "a", label: "A" },
    { value: "b", label: "B" },
    { value: "c", label: "C" },
  ],
};

const make = (id: string, patch: Partial<PublicWorkflow> = {}): PublicWorkflow => ({
  ...exampleWorkflow,
  id,
  params: [...exampleWorkflow.params, loras],
  ...patch,
});

const anime = make("anime");
const general = make("general");
const animeDraft = make("anime-draft", { draftOf: "anime" });
const workflows = [general, anime, animeDraft];
const route = (workflowId: string, modifierIds: string[] = []) => ({
  workflowId,
  modifierIds,
  source: "model" as const,
});

describe("routedWorkflow", () => {
  it("uses the draft partner only when drafts are wanted", () => {
    expect(routedWorkflow(route("anime"), workflows, false)?.id).toBe("anime");
    expect(routedWorkflow(route("anime"), workflows, true)?.id).toBe("anime-draft");
    expect(routedWorkflow(route("general"), workflows, true)?.id).toBe("general");
  });

  it("ignores an unknown workflow or a draft named directly", () => {
    expect(routedWorkflow(route("nope"), workflows, false)).toBeUndefined();
    expect(routedWorkflow(route("anime-draft"), workflows, false)).toBeUndefined();
  });
});

describe("applyRoute", () => {
  const base = {
    workflows,
    current: general,
    currentValues: { prompt: "a fox", seed: 7 },
    remembered: () => undefined,
    quickDraft: false,
    dismissed: () => undefined,
  };

  it("carries the prompt to the routed workflow and adds the suggested LoRAs", () => {
    const result = applyRoute({ ...base, route: route("anime", ["a", "b", "c"]) });
    expect(result?.workflow.id).toBe("anime");
    expect(result?.values.prompt).toBe("a fox");
    expect(result?.values.seed).not.toBe(7);
    expect(result?.values.loras).toEqual([
      { id: "a", strength: 0.8 },
      { id: "b", strength: 0.8 },
    ]);
  });

  it("keeps the LoRAs already chosen, skips dismissed and unknown ones", () => {
    const result = applyRoute({
      ...base,
      current: anime,
      currentValues: { prompt: "a fox", loras: [{ id: "c", strength: 1 }] },
      dismissed: () => new Set(["a"]),
      route: route("anime", ["a", "zzz", "b", "c"]),
    });
    expect(result?.values.loras).toEqual([
      { id: "c", strength: 1 },
      { id: "b", strength: 0.8 },
    ]);
  });

  it("answers nothing when the workflow cannot be used", () => {
    expect(applyRoute({ ...base, route: route("nope") })).toBeUndefined();
    const down = [general, make("anime", { available: false })];
    expect(applyRoute({ ...base, workflows: down, route: route("anime") })).toBeUndefined();
  });
});
