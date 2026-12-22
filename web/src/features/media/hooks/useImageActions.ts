import type { AppImage, PublicWorkflow } from "@comfy/shared";
import { useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../../../components/Toasts";
import { mergeValues, promptText, splitParams, valuesForSubmit } from "../../create/formValues";
import { useCreateFormState } from "../../create/hooks/CreateFormProvider";
import { voiceUser } from "../../create/mediaMode";
import { useCreateJob } from "../../jobs/hooks/useJobMutations";
import { useNsfwVisible } from "../../settings/hooks/useSettings";
import { useWorkflows } from "../../workflows/hooks/useWorkflows";
import { workflowProblem } from "../../workflows/workflowProblem";
import { useImageMutations } from "./useImageMutations";

export interface ImageActions {
  toggleFavourite: (image: AppImage) => void;
  remove: (image: AppImage) => void;
  /** Puts the result's prompt in the prompt box, or `text` instead when given (the original). */
  reusePrompt: (image: AppImage, text?: string) => void;
  reuseSettings: (image: AppImage) => void;
  /** Same settings, new seed, started straight away. */
  variation: (image: AppImage) => void;
  /** Whether an upscale workflow is installed and usable. */
  canUpscale: boolean;
  /** Enlarges the picture with the upscale workflow, started straight away. */
  upscale: (image: AppImage) => void;
  /** Whether a video workflow that takes a voice clip is installed and usable. */
  canSetAsVoice: boolean;
  /** Attaches a sound result to that workflow as its voice clip and opens it. */
  setAsVoice: (image: AppImage) => void;
}

/** Everything a person can do with a result, shared by the feed, library and lightbox. */
export function useImageActions(): ImageActions {
  const navigate = useNavigate();
  const { notify } = useToast();
  const mutations = useImageMutations();
  const form = useCreateFormState();
  const workflows = useWorkflows().data;
  const createJob = useCreateJob();
  const nsfwVisible = useNsfwVisible();

  /** The result's workflow if the form can switch to it; otherwise says why not and returns nothing. */
  const selectableWorkflow = useCallback(
    (image: AppImage): PublicWorkflow | undefined => {
      const workflow = workflows?.find((candidate) => candidate.id === image.workflowId);
      const problem = workflowProblem(workflow, nsfwVisible);
      if (problem) notify(problem, "error");
      return problem ? undefined : workflow;
    },
    [workflows, nsfwVisible, notify],
  );

  const reuseSettings = useCallback(
    (image: AppImage) => {
      const workflow = selectableWorkflow(image);
      if (!workflow) return;
      const values = mergeValues(workflow, image.params);
      if (image.seed !== null && "seed" in values) values.seed = image.seed;
      form.replaceValues(workflow.id, values);
      navigate("/");
    },
    [selectableWorkflow, form, navigate],
  );

  const reusePrompt = useCallback(
    (image: AppImage, text?: string) => {
      const workflow = selectableWorkflow(image);
      if (!workflow) return;
      const promptId = splitParams(workflow).prompt?.id;
      if (!promptId) return notify("That workflow has no prompt to reuse.", "error");
      form.selectWorkflow(workflow.id);
      form.setValue(
        workflow.id,
        promptId,
        text ?? promptText(workflow, mergeValues(workflow, image.params)),
      );
      navigate("/");
    },
    [selectableWorkflow, form, navigate, notify],
  );

  const variation = useCallback(
    (image: AppImage) => {
      const workflow = workflows?.find((candidate) => candidate.id === image.workflowId);
      if (!workflow?.available) return notify("That workflow is not available right now.", "error");
      const values = mergeValues(workflow, image.params);
      if ("seed" in values) values.seed = -1;
      createJob.mutate({
        request: { workflowId: workflow.id, values: valuesForSubmit(workflow, values) },
        prompt: promptText(workflow, values),
      });
      navigate("/");
    },
    [workflows, createJob, navigate, notify],
  );

  const upscaleWorkflow = useMemo(
    () =>
      workflows?.find(
        (candidate) =>
          candidate.kind === "upscale" && candidate.available && (nsfwVisible || !candidate.nsfw),
      ),
    [workflows, nsfwVisible],
  );

  const upscale = useCallback(
    (image: AppImage) => {
      const imageParam = upscaleWorkflow?.params.find((param) => param.type === "image");
      if (!upscaleWorkflow || !imageParam) {
        return notify("No upscale workflow is available.", "error");
      }
      const values = { ...mergeValues(upscaleWorkflow, {}), [imageParam.id]: image.id };
      if ("seed" in values) values.seed = -1;
      createJob.mutate({
        request: {
          workflowId: upscaleWorkflow.id,
          values: valuesForSubmit(upscaleWorkflow, values),
        },
        prompt: "",
      });
      navigate("/");
    },
    [upscaleWorkflow, createJob, navigate, notify],
  );

  const voiceWorkflow = useMemo(
    () => voiceUser((workflows ?? []).filter((w) => nsfwVisible || !w.nsfw)),
    [workflows, nsfwVisible],
  );

  const setAsVoice = useCallback(
    (image: AppImage) => {
      const param = voiceWorkflow?.params.find((candidate) => candidate.type === "audio");
      if (!voiceWorkflow || !param) return notify("No workflow takes a voice clip.", "error");
      form.selectWorkflow(voiceWorkflow.id);
      form.setValue(voiceWorkflow.id, param.id, image.id);
      notify("Voice clip added. Describe the video.");
      navigate("/");
    },
    [voiceWorkflow, form, navigate, notify],
  );

  return useMemo(
    () => ({
      canSetAsVoice: Boolean(voiceWorkflow),
      setAsVoice,
      canUpscale: Boolean(upscaleWorkflow),
      upscale,
      toggleFavourite: (image) => void mutations.setFavourite(image, !image.favourite),
      remove: (image) => void mutations.remove(image),
      reusePrompt,
      reuseSettings,
      variation,
    }),
    [
      mutations,
      reusePrompt,
      reuseSettings,
      variation,
      upscale,
      upscaleWorkflow,
      setAsVoice,
      voiceWorkflow,
    ],
  );
}
