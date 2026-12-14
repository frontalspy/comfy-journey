import type { PublicWorkflow } from "@comfy/shared";

/** A workflow shaped like the bundled example, for tests. */
export const exampleWorkflow: PublicWorkflow = {
  id: "example",
  name: "Example",
  description: "",
  kind: "txt2img",
  nsfw: false,
  available: true,
  unavailableReason: null,
  params: [
    { id: "prompt", label: "Prompt", type: "text", default: "", multiline: true, advanced: false },
    {
      id: "width",
      label: "Width",
      type: "int",
      default: 1024,
      min: 512,
      max: 1536,
      step: 64,
      advanced: false,
    },
    {
      id: "height",
      label: "Height",
      type: "int",
      default: 1024,
      min: 512,
      max: 1536,
      step: 64,
      advanced: false,
    },
    { id: "batch", label: "Images", type: "int", default: 1, min: 1, max: 8, advanced: false },
    { id: "seed", label: "Seed", type: "seed", default: -1, advanced: true },
  ],
};

/** The example plus a LoRA menu with trigger words, one of them NSFW. */
export const loraWorkflow: PublicWorkflow = {
  ...exampleWorkflow,
  id: "loras",
  name: "LoRAs",
  params: [
    ...exampleWorkflow.params,
    {
      id: "modifiers",
      label: "LoRAs",
      type: "modifiers",
      advanced: false,
      default: [],
      maxCount: 2,
      strength: { min: 0, max: 1.5, step: 0.05, default: 0.8 },
      choices: [
        { value: "alpha", label: "Alpha Style", triggerWords: ["vivid", "soft glow"] },
        { value: "beta", label: "B3TA", triggerWords: ["b3ta"] },
        { value: "gamma", label: "Gamma", triggerWords: ["gammaword"], nsfw: true },
        { value: "delta", label: "Delta" },
      ],
    },
  ],
};
