import type { WorkflowManifest } from "@comfy/shared";
import type { ComfyWorkflow } from "../comfy/types.js";
import { type ChosenModifier, insertModifierChain } from "./modifierChain.js";
import { h3MediaItems, type ResolvedImage } from "./resolvedImages.js";
import { buildValuesSchema } from "./valuesSchema.js";

export class WorkflowParamsError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(`Invalid workflow values: ${issues.join("; ")}`);
    this.name = "WorkflowParamsError";
    this.issues = issues;
  }
}

export interface AppliedWorkflow {
  /** A new graph; the template is never mutated. */
  workflow: ComfyWorkflow;
  /**
   * Every exposed value after defaults and the random seed were resolved (saved as the snapshot).
   * An `images` parameter holds the ResolvedImage objects it was given, not stored image ids: the
   * caller keeps the ids for the snapshot.
   */
  values: Record<string, unknown>;
}

export interface ApplyOptions {
  /** [0, 1) source for random seeds and media uids. Defaults to Math.random. */
  random?: () => number;
}

const RANDOM_SEED_RANGE = 2 ** 32;

/**
 * Sets only what the manifest exposes. Unknown ids, out-of-range values and wrong types throw
 * WorkflowParamsError. For an `image` parameter the worker passes the ComfyUI file name it
 * uploaded, not the stored image id; for `images` an array of ResolvedImage. An optional image
 * left out leaves the template untouched, unless the manifest says `removeWhenEmpty`.
 */
export function applyParams(
  template: ComfyWorkflow,
  manifest: WorkflowManifest,
  values: Record<string, unknown>,
  options: ApplyOptions = {},
): AppliedWorkflow {
  const parsed = buildValuesSchema(manifest, { images: "resolved" }).safeParse(values);
  if (!parsed.success) {
    throw new WorkflowParamsError(
      parsed.error.issues.map((issue) => `${issue.path.join(".") || "values"}: ${issue.message}`),
    );
  }
  const random = options.random ?? Math.random;
  const resolved: Record<string, unknown> = { ...parsed.data };
  const workflow = structuredClone(template);
  const removals = new Set<string>();
  // Picture and sound params may feed one media loader input, so its list is written once.
  const media = new Map<string, { nodeId: string; input: string; items: object[] }>();

  for (const param of manifest.params) {
    let value = resolved[param.id];
    if (param.type === "modifiers") {
      try {
        insertModifierChain(workflow, param, (value ?? []) as ChosenModifier[]);
      } catch (err) {
        throw new WorkflowParamsError([err instanceof Error ? err.message : String(err)]);
      }
      continue;
    }
    if (param.type === "seed" && value === -1) {
      value = Math.floor(random() * RANDOM_SEED_RANGE);
      resolved[param.id] = value;
    }
    if (param.type === "boolean") {
      const dropped = value ? param.removeWhenOn : param.removeWhenOff;
      for (const nodeId of dropped ?? []) removals.add(nodeId);
    }
    if (param.type === "image" && param.removeWhenEmpty && value === undefined && param.target) {
      removals.add(param.target.nodeId);
    }
    if (param.type === "image" && value !== undefined) {
      for (const { nodeId, input } of param.enables ?? []) {
        const node = workflow[nodeId];
        if (node) node.inputs[input] = true;
      }
    }
    if (value === undefined || !param.target) continue;
    const node = workflow[param.target.nodeId];
    if (!node) throw new WorkflowParamsError([`${param.id}: target node is missing`]);
    if (param.type !== "images" && param.type !== "audio") {
      node.inputs[param.target.input] = value;
      continue;
    }
    const key = `${param.target.nodeId}.${param.target.input}`;
    const list = media.get(key) ?? { ...param.target, items: [] };
    list.items.push(
      ...(param.type === "images"
        ? h3MediaItems("picture", value as ResolvedImage[], random)
        : h3MediaItems("audio", [value as ResolvedImage], random)),
    );
    media.set(key, list);
  }
  for (const { nodeId, input, items } of media.values()) {
    const node = workflow[nodeId];
    if (node) node.inputs[input] = JSON.stringify(items);
  }
  for (const nodeId of removals) delete workflow[nodeId];
  // A removed picture loader must not leave a dangling link in the node that read it.
  for (const node of Object.values(workflow)) {
    for (const [name, input] of Object.entries(node.inputs)) {
      if (Array.isArray(input) && typeof input[0] === "string" && removals.has(input[0])) {
        delete node.inputs[name];
      }
    }
  }
  return { workflow, values: resolved };
}
