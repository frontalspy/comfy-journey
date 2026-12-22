import type { PublicParam, PublicWorkflow } from "@comfy/shared";
import type { FormValues } from "./formValues";

type PictureParam = Extract<PublicParam, { type: "image" | "images" }>;

/** The most pictures the prompt bar accepts; the server narrows this per workflow. */
export const MAX_ATTACHMENTS = 12;

const pictureParams = (workflow: PublicWorkflow): PictureParam[] =>
  workflow.params.filter((p): p is PictureParam => p.type === "image" || p.type === "images");

/** How many pictures a workflow can take in all. */
export function pictureCapacity(workflow: PublicWorkflow): number {
  return pictureParams(workflow).reduce(
    (sum, p) => sum + (p.type === "images" ? p.maxCount : 1),
    0,
  );
}

/** Whether any of the workflow's picture parameters holds a picture. */
export function hasPictures(workflow: PublicWorkflow, values: FormValues): boolean {
  return pictureParams(workflow).some((param) => {
    const value = values[param.id];
    return Array.isArray(value) ? value.length > 0 : typeof value === "string" && value !== "";
  });
}

/** Whether any of the workflow's voice parameters holds a clip. */
export function hasVoice(workflow: PublicWorkflow, values: FormValues): boolean {
  return workflow.params.some(
    (param) => param.type === "audio" && typeof values[param.id] === "string",
  );
}

/**
 * Puts attached pictures into a workflow's picture parameters, in order: each single picture slot
 * takes one, a list takes as many as it holds. Slots left over are emptied so nothing stale stays.
 * Pictures beyond the workflow's capacity are not placed (callers check capacity first).
 */
export function fillPictures(
  workflow: PublicWorkflow,
  values: FormValues,
  ids: readonly string[],
): FormValues {
  const next = { ...values };
  const rest = [...ids];
  for (const param of pictureParams(workflow)) {
    if (param.type === "image") {
      next[param.id] = rest.shift() ?? null;
    } else {
      next[param.id] = rest.splice(0, param.maxCount);
    }
  }
  return next;
}
