import type { PublicWorkflow, WorkflowKind } from "@comfy/shared";

export type MediaMode = "image" | "video";

export const MEDIA_MODES: readonly { mode: MediaMode; label: string }[] = [
  { mode: "image", label: "Images" },
  { mode: "video", label: "Videos" },
];

export function modeOfKind(kind: WorkflowKind): MediaMode {
  return kind === "i2v" || kind === "t2v" ? "video" : "image";
}

/** The workflow to switch to for a mode: the first full-quality one that can run now. */
export function firstWorkflowOfMode(
  workflows: readonly PublicWorkflow[],
  mode: MediaMode,
): PublicWorkflow | undefined {
  const ofMode = workflows.filter(
    (workflow) => modeOfKind(workflow.kind) === mode && !workflow.draftOf,
  );
  return ofMode.find((workflow) => workflow.available) ?? ofMode[0];
}

/** Whether the mode has any quick-draft workflow, so the Quick draft chip applies. */
export function modeHasDraft(workflows: readonly PublicWorkflow[], mode: MediaMode): boolean {
  return workflows.some((workflow) => workflow.draftOf && modeOfKind(workflow.kind) === mode);
}

/** The other half of a full / quick-draft pair, if the workflow has one. */
export function draftPartner(
  workflows: readonly PublicWorkflow[],
  workflow: PublicWorkflow,
): PublicWorkflow | undefined {
  return workflow.draftOf
    ? workflows.find((candidate) => candidate.id === workflow.draftOf)
    : workflows.find((candidate) => candidate.draftOf === workflow.id);
}
