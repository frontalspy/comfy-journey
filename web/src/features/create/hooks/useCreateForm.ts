import type { PublicWorkflow } from "@comfy/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { comfyApi } from "../../../api/comfyApi";
import { useToast } from "../../../components/Toasts";
import { readStored, writeStored } from "../../../storage";
import { useSystem } from "../../activity/hooks/useSystem";
import { useCreateJob } from "../../jobs/hooks/useJobMutations";
import { useNsfwVisible } from "../../settings/hooks/useSettings";
import { useVisibleWorkflows } from "../../workflows/hooks/useWorkflows";
import { fillPictures, hasPictures, hasVoice, pictureCapacity } from "../attachments";
import { applyRoute, type RoutedForm } from "../autoRoute";
import { expectedCount, expectedRatio } from "../feedModel";
import {
  carryValues,
  type FormValues,
  mergeValues,
  missingRequirement,
  promptText,
  splitParams,
  valuesForSubmit,
} from "../formValues";
import { draftPartner, modeOfKind } from "../mediaMode";
import {
  addToHistory,
  applyPreset,
  HISTORY_KEY,
  parseHistory,
  presetBlocker,
  type StylePreset,
} from "../promptLibrary";
import { type RoutingState, useCreateFormState } from "./CreateFormProvider";

/**
 * How long Create waits for the router before using the workflow already selected. It must cover
 * the server loading the model after another one was in memory (several seconds).
 */
const ROUTE_WAIT_MS = 15_000;

/** The placeholder run: the prompt, and as many tiles, of the same shape, as the run will make. */
function routingState(workflow: PublicWorkflow, values: FormValues): RoutingState {
  const meta = { workflowId: workflow.id, prompt: promptText(workflow, values).trim(), values };
  const aspect = typeof values.aspect === "string" ? /^(\d+):(\d+)/.exec(values.aspect) : null;
  const ratio =
    typeof values.width === "number"
      ? expectedRatio(meta)
      : aspect
        ? Number(aspect[1]) / Number(aspect[2])
        : modeOfKind(workflow.kind) === "video"
          ? 16 / 9
          : 1;
  return { prompt: meta.prompt, count: expectedCount(meta), ratio };
}

export interface CreateForm {
  workflows: PublicWorkflow[];
  workflow: PublicWorkflow | undefined;
  values: FormValues;
  isPending: boolean;
  error: Error | null;
  blocker: string | undefined;
  submitting: boolean;
  selectWorkflow: (workflowId: string) => void;
  /** Whether Auto uses quick-draft workflows; changing it also moves the form to the partner. */
  quickDraft: boolean;
  setQuickDraft: (quickDraft: boolean) => void;
  /** Whether Create asks the server to enhance the prompt, where the workflow supports it. */
  enhance: boolean;
  setEnhance: (enhance: boolean) => void;
  /** Pictures attached from the prompt bar; Auto routes to a workflow that can use them. */
  attachments: string[];
  setAttachments: (ids: string[]) => void;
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
  const queryClient = useQueryClient();
  const nsfwVisible = useNsfwVisible();
  // The router needs the language model, which the server reports as "prompt help".
  const routerReady = useSystem().data?.promptEnhance === true;
  const { notify } = useToast();
  const attached = state.attachments;
  // True from pressing Create until the job is accepted, so a second press cannot start a twin.
  const [routing, setRouting] = useState(false);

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

  /** The selected workflow's values with the attached pictures placed, when it can take them. */
  const withAttachments = useCallback(
    (target: PublicWorkflow, targetValues: FormValues): FormValues =>
      attached.length > 0 && pictureCapacity(target) >= attached.length
        ? fillPictures(target, targetValues, attached)
        : targetValues,
    [attached],
  );

  const blocker = workflow
    ? workflow.available
      ? missingRequirement(workflow, withAttachments(workflow, values))
      : (workflow.unavailableReason ?? "This workflow is not available.")
    : "No workflow is available.";

  /** What the router chose for this prompt, or undefined when it is slow, off or unusable. */
  const routeFor = useCallback(
    async (current: PublicWorkflow, currentValues: FormValues): Promise<RoutedForm | undefined> => {
      const prompt = promptText(current, currentValues).trim();
      if (!prompt) return undefined;
      const body = { prompt, mode: modeOfKind(current.kind), imageCount: attached.length };
      const timeout = new Promise<undefined>((resolve) => setTimeout(resolve, ROUTE_WAIT_MS));
      const route = await Promise.race([
        queryClient.fetchQuery({
          queryKey: ["route", body.mode, body.imageCount, prompt, nsfwVisible],
          queryFn: () => comfyApi.routePrompt(body),
          staleTime: Number.POSITIVE_INFINITY,
        }),
        timeout,
      ]).catch(() => undefined);
      if (!route) return undefined;
      return applyRoute({
        route,
        workflows,
        current,
        currentValues,
        remembered: state.rememberedValues,
        quickDraft: state.quickDraft,
        dismissed: (workflowId) => state.dismissedModifiers.get(workflowId),
        attachments: attached,
      });
    },
    [queryClient, nsfwVisible, workflows, state, attached],
  );

  const submitNow = useCallback(async (): Promise<boolean> => {
    if (!workflow || blocker) return false;
    // The prompt leaves the box as soon as Create is pressed; it comes back if the job is refused.
    const promptId = splitParams(workflow).prompt?.id;
    const typed = promptId ? values[promptId] : undefined;
    if (promptId) state.setValue(workflow.id, promptId, "");
    const restorePrompt = (): void => {
      if (promptId && typeof typed === "string") state.setValue(workflow.id, promptId, typed);
    };
    // Auto: unless the person picked this workflow (Edit, a preset), let the router choose.
    let chosen: RoutedForm = { workflow, values: withAttachments(workflow, values) };
    // A voice line was asked for by name, so there is nothing to route.
    const speaking = workflow.kind === "t2a";
    if (!speaking && !state.pinned && routerReady && splitParams(workflow).prompt) {
      state.setRouting(routingState(workflow, values));
      try {
        const routed = await routeFor(workflow, values);
        // A chosen voice clip is never dropped: a workflow that cannot use it is not taken.
        const keepsVoice =
          routed && (!hasVoice(workflow, values) || hasVoice(routed.workflow, routed.values));
        if (keepsVoice && !missingRequirement(routed.workflow, routed.values)) chosen = routed;
      } finally {
        state.setRouting(null);
      }
    }
    // Pictures attached for a video wait while a voice line is made.
    if (!speaking && pictureCapacity(chosen.workflow) < attached.length) {
      notify(
        `${chosen.workflow.name} cannot use ${attached.length === 1 ? "that picture" : "those pictures"}. Remove ${attached.length === 1 ? "it" : "them"}, or turn on prompt help so a workflow that takes pictures can be chosen.`,
        "error",
      );
      restorePrompt();
      return false;
    }
    const prompt = promptText(chosen.workflow, chosen.values);
    // Enhancement rewrites a text prompt, so it is asked for only where there is no picture.
    const enhance =
      state.enhance &&
      routerReady &&
      chosen.workflow.enhance === true &&
      !hasPictures(chosen.workflow, chosen.values);
    try {
      await createJob.mutateAsync({
        request: {
          workflowId: chosen.workflow.id,
          values: valuesForSubmit(chosen.workflow, chosen.values),
          ...(enhance ? { enhance: true } : {}),
        },
        prompt,
      });
      // Accepted: remember it in the history, then start the next prompt fresh.
      // On failure the typed prompt stays and nothing is recorded.
      const history = readStored(HISTORY_KEY, parseHistory) ?? [];
      writeStored(HISTORY_KEY, addToHistory(history, prompt));
      const chosenPromptId = splitParams(chosen.workflow).prompt?.id;
      // A routed upscaler is not selected: with no prompt box, the next request could not be typed.
      if (chosen.workflow.id !== workflow.id && chosenPromptId) {
        state.replaceValues(chosen.workflow.id, chosen.values, false);
      }
      if (chosenPromptId) state.setValue(chosen.workflow.id, chosenPromptId, "");
      state.unpin();
      if (!speaking) state.setAttachments([]);
      return true;
    } catch {
      restorePrompt();
      return false; // useCreateJob already told the user.
    }
  }, [
    workflow,
    blocker,
    values,
    createJob,
    state,
    routerReady,
    routeFor,
    withAttachments,
    attached,
    notify,
  ]);

  const submit = useCallback(async (): Promise<boolean> => {
    if (routing) return false;
    setRouting(true);
    try {
      return await submitNow();
    } finally {
      setRouting(false);
    }
  }, [routing, submitNow]);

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
      false,
    );
  }

  function setQuickDraft(quickDraft: boolean): void {
    state.setQuickDraft(quickDraft);
    // A quick draft is made from text only, so pictures attached so far are let go.
    if (quickDraft) state.setAttachments([]);
    const partner = workflow ? draftPartner(workflows, workflow) : undefined;
    // Only a workflow of the other kind has anything to switch to.
    if (partner && Boolean(partner.draftOf) === quickDraft) selectWorkflow(partner.id);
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
    submitting: createJob.isPending || routing,
    selectWorkflow,
    quickDraft: state.quickDraft,
    setQuickDraft,
    enhance: state.enhance,
    setEnhance: state.setEnhance,
    attachments: state.attachments,
    setAttachments: state.setAttachments,
    setValue,
    submit,
    applyPreset: applyStylePreset,
  };
}
