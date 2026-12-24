import { workflowManifestSchema } from "@comfy/shared";
import { expect, it } from "vitest";
import type { ComfyWorkflow } from "../comfy/types.js";
import { applyParams } from "./applyParams.js";

const manifest = workflowManifestSchema.parse({
  id: "two-pictures",
  name: "Two pictures",
  description: "",
  kind: "img2img",
  params: [
    { id: "first", label: "First", type: "image", target: { nodeId: "1", input: "image" } },
    {
      id: "second",
      label: "Second",
      type: "image",
      required: false,
      removeWhenEmpty: true,
      target: { nodeId: "2", input: "image" },
    },
  ],
});
const template: ComfyWorkflow = {
  "1": { class_type: "LoadImage", inputs: { image: "a.png" } },
  "2": { class_type: "LoadImage", inputs: { image: "b.png" } },
  "3": { class_type: "Encode", inputs: { "images.image_1": ["1", 0], "images.image_2": ["2", 0] } },
};

it("drops an empty optional picture and the link that read it", () => {
  const { workflow } = applyParams(template, manifest, { first: "one.png" });
  expect(workflow["2"]).toBeUndefined();
  expect(workflow["3"]?.inputs).toEqual({ "images.image_1": ["1", 0] });
});

it("keeps the picture when one is given", () => {
  const { workflow } = applyParams(template, manifest, { first: "one.png", second: "two.png" });
  expect(workflow["2"]?.inputs.image).toBe("two.png");
  expect(workflow["3"]?.inputs["images.image_2"]).toEqual(["2", 0]);
});

it("turns a stage on only when its picture is given", () => {
  const switched = workflowManifestSchema.parse({
    ...manifest,
    params: [
      {
        id: "first",
        label: "First",
        type: "image",
        required: false,
        target: { nodeId: "1", input: "image" },
        enables: [{ nodeId: "1", input: "enabled" }],
      },
    ],
  });
  const graph: ComfyWorkflow = {
    "1": { class_type: "Studio", inputs: { image: "", enabled: false } },
  };
  expect(applyParams(graph, switched, { first: "one.png" }).workflow["1"]?.inputs.enabled).toBe(
    true,
  );
  expect(applyParams(graph, switched, {}).workflow["1"]?.inputs.enabled).toBe(false);
});
