import type { PublicWorkflow } from "@comfy/shared";
import { useToast } from "../../../components/Toasts";
import { useNsfwVisible } from "../../settings/hooks/useSettings";
import { useWorkflows } from "../../workflows/hooks/useWorkflows";
import { workflowProblem } from "../../workflows/workflowProblem";
import type { FeedGroup } from "../feedModel";
import { carryValues, mergeValues, splitParams } from "../formValues";
import { useCreateFormState } from "./CreateFormProvider";

export interface EditRun {
  /** Whether this run was made from a prompt, so there is something to edit. */
  canEdit: (group: FeedGroup) => boolean;
  /** Loads the run's prompt and settings into the form (with a fresh seed) and focuses the prompt. */
  editRun: (group: FeedGroup) => void;
  /** Whether this run came from a quick-draft workflow whose full-quality partner is installed. */
  canRunFullQuality: (group: FeedGroup) => boolean;
  /** Loads the draft run into its full-quality partner with a fresh seed; nothing is submitted. */
  runFullQuality: (group: FeedGroup) => void;
}

function workflowOf(group: FeedGroup, workflows: PublicWorkflow[] | undefined) {
  const id = group.meta?.workflowId ?? group.job?.workflowId ?? group.images[0]?.workflowId;
  return workflows?.find((candidate) => candidate.id === id);
}

export function useEditRun(): EditRun {
  const workflows = useWorkflows().data;
  const nsfwVisible = useNsfwVisible();
  const form = useCreateFormState();
  const { notify } = useToast();

  function draftPair(group: FeedGroup) {
    const draft = workflowOf(group, workflows);
    const full = draft?.draftOf
      ? workflows?.find((candidate) => candidate.id === draft.draftOf)
      : undefined;
    return draft && full ? { draft, full } : undefined;
  }

  return {
    canRunFullQuality: (group) => Boolean(draftPair(group)),
    runFullQuality: (group) => {
      const pair = draftPair(group);
      const problem = workflowProblem(pair?.full, nsfwVisible);
      if (!pair || problem) {
        return notify(problem ?? "Could not load the full-quality version.", "error");
      }
      const draftValues = mergeValues(pair.draft, group.meta?.values ?? group.images[0]?.params);
      const values = carryValues(
        pair.draft,
        draftValues,
        pair.full,
        form.rememberedValues(pair.full.id),
      );
      if ("seed" in values) values.seed = -1;
      form.replaceValues(pair.full.id, values);
      form.setQuickDraft(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      document.getElementById("prompt-input")?.focus({ preventScroll: true });
    },
    canEdit: (group) => {
      const workflow = workflowOf(group, workflows);
      return Boolean(workflow && splitParams(workflow).prompt);
    },
    editRun: (group) => {
      const workflow = workflowOf(group, workflows);
      const problem = workflowProblem(workflow, nsfwVisible);
      if (!workflow || problem) return notify(problem ?? "Could not edit that run.", "error");
      const values = mergeValues(workflow, group.meta?.values ?? group.images[0]?.params);
      if ("seed" in values) values.seed = -1;
      form.replaceValues(workflow.id, values);
      form.setQuickDraft(Boolean(workflow.draftOf));
      window.scrollTo({ top: 0, behavior: "smooth" });
      document.getElementById("prompt-input")?.focus({ preventScroll: true });
    },
  };
}
