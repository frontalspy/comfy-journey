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

const alpha = make("alpha");
const beta = make("beta");
const alphaDraft = make("alpha-draft", { draftOf: "alpha" });
const workflows = [beta, alpha, alphaDraft];
const route = (workflowId: string, modifierIds: string[] = []) => ({
  workflowId,
  modifierIds,
  source: "model" as const,
});

describe("routedWorkflow", () => {
  it("uses the draft partner only when drafts are wanted", () => {
    expect(routedWorkflow(route("alpha"), workflows, false)?.id).toBe("alpha");
    expect(routedWorkflow(route("alpha"), workflows, true)?.id).toBe("alpha-draft");
    expect(routedWorkflow(route("beta"), workflows, true)?.id).toBe("beta");
  });

  it("ignores an unknown workflow or a draft named directly", () => {
    expect(routedWorkflow(route("nope"), workflows, false)).toBeUndefined();
    expect(routedWorkflow(route("alpha-draft"), workflows, false)).toBeUndefined();
  });
});

describe("applyRoute", () => {
  const base = {
    workflows,
    current: beta,
    currentValues: { prompt: "a fox", seed: 7 },
    remembered: () => undefined,
    quickDraft: false,
    dismissed: () => undefined,
  };

  it("carries the prompt to the routed workflow and adds the suggested LoRAs", () => {
    const result = applyRoute({ ...base, route: route("alpha", ["a", "b", "c"]) });
    expect(result?.workflow.id).toBe("alpha");
    expect(result?.values.prompt).toBe("a fox");
    expect(result?.values.seed).not.toBe(7);
    expect(result?.values.loras).toEqual([
      { id: "a", strength: 0.55 },
      { id: "b", strength: 0.55 },
    ]);
  });

  it("keeps the LoRAs already chosen, skips dismissed and unknown ones", () => {
    const result = applyRoute({
      ...base,
      current: alpha,
      currentValues: { prompt: "a fox", loras: [{ id: "c", strength: 1 }] },
      dismissed: () => new Set(["a"]),
      route: route("alpha", ["a", "zzz", "b", "c"]),
    });
    expect(result?.values.loras).toEqual([
      { id: "c", strength: 1 },
      { id: "b", strength: 0.55 },
    ]);
  });

  it("gives the prompt's own trigger words the slots before the model's picks, and eases strengths", () => {
    const withTriggers = make("gamma", {
      params: [
        ...exampleWorkflow.params,
        {
          ...loras,
          maxCount: 3,
          choices: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
            { value: "c", label: "C", triggerWords: ["large breasts"] },
          ],
        },
      ],
    });
    const result = applyRoute({
      ...base,
      workflows: [beta, withTriggers],
      currentValues: { prompt: "a woman with large breasts" },
      route: route("gamma", ["a", "b"]),
    });
    // The trigger word's LoRA comes first; the model's picks fill what is left (3 slots).
    expect(result?.values.loras).toEqual([
      { id: "c", strength: 0.45 },
      { id: "a", strength: 0.45 },
      { id: "b", strength: 0.45 },
    ]);
  });

  it("answers nothing when the workflow cannot be used", () => {
    expect(applyRoute({ ...base, route: route("nope") })).toBeUndefined();
    const down = [beta, make("alpha", { available: false })];
    expect(applyRoute({ ...base, workflows: down, route: route("alpha") })).toBeUndefined();
  });
});
