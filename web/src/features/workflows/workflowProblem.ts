import type { PublicWorkflow } from "@comfy/shared";

/** Why the create form cannot switch to this workflow, or undefined when it can. */
export function workflowProblem(
  workflow: PublicWorkflow | undefined,
  nsfwVisible: boolean,
): string | undefined {
  if (!workflow) return "That workflow is no longer installed.";
  if (workflow.nsfw && !nsfwVisible) {
    return "That workflow is hidden. Turn on NSFW content in Settings to use it.";
  }
  if (!workflow.available) {
    return `That workflow needs attention: ${workflow.unavailableReason ?? "unavailable"}.`;
  }
  return undefined;
}
