import { useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { QueryBoundary } from "../../components/QueryBoundary";
import { useSystem } from "../activity/hooks/useSystem";
import { hasPictures } from "./attachments";
import { Feed } from "./components/Feed";
import { ImageInputBar } from "./components/ImageInputBar";
import { PromptBar } from "./components/PromptBar";
import { PromptsSheet } from "./components/PromptsSheet";
import { SettingsDialog } from "./components/SettingsDialog";
import { type FormValues, promptText, splitParams } from "./formValues";
import { useCreateForm } from "./hooks/useCreateForm";
import { useTriggerWords } from "./hooks/useTriggerWords";
import {
  firstWorkflowOfMode,
  MEDIA_MODES,
  type MediaMode,
  modeHasDraft,
  modeOfKind,
  voiceMaker,
  voiceUser,
} from "./mediaMode";

/** Create: the prompt bar pinned on top, the result feed below. */
export function CreateScreen() {
  const form = useCreateForm();
  const system = useSystem();
  const triggers = useTriggerWords(form);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const { workflow } = form;
  const promptParam = workflow ? splitParams(workflow).prompt : undefined;
  // A workflow with no prompt (an upscaler) starts from a picture instead.
  const imageParam =
    workflow && !promptParam ? workflow.params.find((param) => param.type === "image") : undefined;
  const mode = workflow ? modeOfKind(workflow.kind) : "image";
  const speaking = workflow?.kind === "t2a";
  // A line of dialogue is spoken as typed: there is nothing to rewrite.
  const enhanceAvailable = system.data?.promptEnhance === true && !speaking;
  const speaker = voiceMaker(form.workflows);
  const backToVideos = (): void => {
    const target = voiceUser(form.workflows) ?? firstWorkflowOfMode(form.workflows, "video");
    if (target) form.selectWorkflow(target.id);
  };
  const summary = summaryLine(form.values);
  // The Images / Videos switch only makes sense when both kinds are installed.
  const bothModes = MEDIA_MODES.every((entry) => firstWorkflowOfMode(form.workflows, entry.mode));
  const switchMode = (next: MediaMode): void => {
    const target = firstWorkflowOfMode(form.workflows, next);
    if (target && next !== mode) form.selectWorkflow(target.id);
  };

  return (
    <QueryBoundary isPending={form.isPending} error={form.error}>
      {!workflow ? (
        <EmptyState title="No workflows installed">
          <p>Add a workflow folder to the server and refresh the Workflows page.</p>
        </EmptyState>
      ) : (
        <>
          {imageParam ? (
            <ImageInputBar
              imageId={
                typeof form.values[imageParam.id] === "string"
                  ? String(form.values[imageParam.id])
                  : null
              }
              onImageChange={(imageId) => form.setValue(imageParam.id, imageId)}
              onSubmit={() => void form.submit()}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenPrompts={() => setPromptsOpen(true)}
              blocker={form.blocker}
              submitting={form.submitting}
              submitLabel={workflow.kind === "upscale" ? "Upscale" : "Create"}
              summary={summary}
            />
          ) : (
            <PromptBar
              prompt={promptText(workflow, form.values)}
              placeholder={
                speaking ? "Type the line to be spoken…" : "Describe what you want to see…"
              }
              notice={
                speaking ? (
                  <p className="prompt-hint muted">
                    Making a voice line.{" "}
                    <button type="button" className="btn btn-small" onClick={backToVideos}>
                      Back to videos
                    </button>
                  </p>
                ) : undefined
              }
              onPromptChange={(text) => form.setValue(promptParam?.id ?? "prompt", text)}
              onSubmit={() => void form.submit()}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenPrompts={() => setPromptsOpen(true)}
              blocker={form.blocker}
              submitting={form.submitting}
              summary={summary}
              attachedIds={form.attachments}
              onAttachedIdsChange={form.setAttachments}
              mode={bothModes ? mode : undefined}
              onModeChange={switchMode}
              attachBlockedReason={
                speaking
                  ? "A voice line takes no pictures"
                  : form.quickDraft && modeHasDraft(form.workflows, mode)
                    ? "Quick draft makes videos from text only"
                    : undefined
              }
            />
          )}
          {system.data?.comfyui === "offline" ? (
            <p className="banner banner-bad" role="status">
              ComfyUI is not reachable right now. New creations will wait or fail until it is back.
            </p>
          ) : null}
          <SettingsDialog
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            workflow={workflow}
            values={form.values}
            onChange={triggers.setSetting}
            hiddenParamId={imageParam?.id}
            onMakeVoiceLine={
              speaker && !speaking
                ? () => {
                    form.selectWorkflow(speaker.id);
                    setSettingsOpen(false);
                  }
                : undefined
            }
            quickDraft={
              !speaking && modeHasDraft(form.workflows, mode)
                ? { checked: form.quickDraft, onChange: form.setQuickDraft }
                : undefined
            }
            enhance={
              enhanceAvailable && workflow.enhance === true && promptParam
                ? {
                    checked: form.enhance,
                    onChange: form.setEnhance,
                    disabledReason:
                      form.attachments.length > 0 || hasPictures(workflow, form.values)
                        ? "Not used with reference pictures."
                        : undefined,
                  }
                : undefined
            }
          />
          <PromptsSheet
            open={promptsOpen}
            onClose={() => setPromptsOpen(false)}
            workflows={form.workflows}
            workflow={workflow}
            values={form.values}
            prompt={promptParam ? promptText(workflow, form.values) : undefined}
            onPromptChange={triggers.replacePrompt}
            onApplyPreset={form.applyPreset}
            enhanceAvailable={enhanceAvailable}
          />
          <Feed mode={mode} />
        </>
      )}
    </QueryBoundary>
  );
}

function summaryLine(values: FormValues): string {
  const { width, height, batch, megapixels } = values;
  return [
    typeof width === "number" && typeof height === "number" ? `${width} × ${height}` : "",
    typeof batch === "number" && batch > 1 ? `${batch} images` : "",
    typeof megapixels === "number" ? `${megapixels} megapixels` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
