import type { PublicWorkflow } from "@comfy/shared";
import { useCallback, useMemo } from "react";
import { readStored, writeStored } from "../../../storage";
import { useCreateJob } from "../../jobs/hooks/useJobMutations";
import { useVisibleWorkflows } from "../../workflows/hooks/useWorkflows";
import {
  carryValues,
  type FormValues,
  mergeValues,
  missingRequirement,
  promptText,
  splitParams,
  valuesForSubmit,
} from "../formValues";
import {
  addToHistory,
  applyPreset,
  HISTORY_KEY,
  parseHistory,
  presetBlocker,
  type StylePreset,
} from "../promptLibrary";
import { useCreateFormState } from "./CreateFormProvider";

export interface CreateForm {
  workflows: PublicWorkflow[];
  workflow: PublicWorkflow | undefined;
  values: FormValues;
  isPending: boolean;
  error: Error | null;
  blocker: string | undefined;
  submitting: boolean;
  selectWorkflow: (workflowId: string) => void;
  setValue: (paramId: string, value: unknown) => void;
  /** Starts a job with the current values. Resolves true when the server accepted it. */
  submit: () => Promise<boolean>;
  /** Selects the preset's workflow with its settings; the prompt, seed and pictures stay. */
  applyPreset: (preset: StylePreset) => void;
}

/** The selected workflow, its validated values and the submit action, in one place. */
export function useCreateForm(): CreateForm {
  const { workflows, isPending, error } = useVisibleWorkflows();
  const state = useCreateFormState();
  const createJob = useCreateJob();

  const workflow = useMemo(() => {
    const usable = workflows.filter((candidate) => candidate.available);
    return (
      usable.find((candidate) => candidate.id === state.workflowId) ?? usable[0] ?? workflows[0]
    );
  }, [workflows, state.workflowId]);

  const remembered = workflow ? state.rememberedValues(workflow.id) : undefined;
  const values = useMemo(
    () => (workflow ? mergeValues(workflow, remembered) : {}),
    [workflow, remembered],
  );

  const setValue = useCallback(
    (paramId: string, value: unknown) => {
      if (workflow) state.setValue(workflow.id, paramId, value);
    },
    [workflow, state],
  );

  const blocker = workflow
    ? workflow.available
      ? missingRequirement(workflow, values)
      : (workflow.unavailableReason ?? "This workflow is not available.")
    : "No workflow is available.";

  const submit = useCallback(async (): Promise<boolean> => {
    if (!workflow || blocker) return false;
    const prompt = promptText(workflow, values);
    try {
      await createJob.mutateAsync({
        request: { workflowId: workflow.id, values: valuesForSubmit(workflow, values) },
        prompt,
      });
      // Accepted: remember it in the history, then start the next prompt fresh.
      // On failure the typed prompt stays and nothing is recorded.
      const history = readStored(HISTORY_KEY, parseHistory) ?? [];
      writeStored(HISTORY_KEY, addToHistory(history, prompt));
      const promptId = splitParams(workflow).prompt?.id;
      if (promptId) state.setValue(workflow.id, promptId, "");
      return true;
    } catch {
      return false; // useCreateJob already told the user.
    }
  }, [workflow, blocker, values, createJob, state]);

  /** Switches workflow, bringing the prompt and any shared settings along. */
  function selectWorkflow(workflowId: string): void {
    const target = workflows.find((candidate) => candidate.id === workflowId);
    if (!workflow || !target || target.id === workflow.id) {
      state.selectWorkflow(workflowId);
      return;
    }
    state.replaceValues(
      target.id,
      carryValues(workflow, values, target, state.rememberedValues(target.id)),
    );
  }

  function applyStylePreset(preset: StylePreset): void {
    const target = workflows.find((candidate) => candidate.id === preset.workflowId);
    if (!target || presetBlocker(preset, workflows)) return;
    // The text in the prompt box carries over; a screen without one leaves the target's own.
    const prompt =
      workflow && splitParams(workflow).prompt ? promptText(workflow, values) : undefined;
    const remembered = state.rememberedValues(target.id);
    state.replaceValues(target.id, applyPreset({ workflow: target, preset, remembered, prompt }));
  }

  return {
    workflows,
    workflow,
    values,
    isPending,
    error,
    blocker,
    submitting: createJob.isPending,
    selectWorkflow,
    setValue,
    submit,
    applyPreset: applyStylePreset,
  };
}
