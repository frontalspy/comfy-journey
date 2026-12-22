import { useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { QueryBoundary } from "../../components/QueryBoundary";
import { useSystem } from "../activity/hooks/useSystem";
import { hasPictures } from "./attachments";
import { EnhanceToggle } from "./components/EnhanceToggle";
import { Feed } from "./components/Feed";
import { ImageInputBar } from "./components/ImageInputBar";
import { PromptBar } from "./components/PromptBar";
import { PromptsSheet } from "./components/PromptsSheet";
import { QuickDraftChip } from "./components/QuickDraftChip";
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
  const enhanceAvailable = system.data?.promptEnhance === true;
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
              placeholder={"Describe what you want to see…"}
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
                form.quickDraft && modeHasDraft(form.workflows, mode)
                  ? "Quick draft makes videos from text only"
                  : undefined
              }
            />
          )}
          <QuickDraftChip
            workflows={form.workflows}
            mode={mode}
            quickDraft={form.quickDraft}
            onQuickDraftChange={form.setQuickDraft}
          />
          {enhanceAvailable && workflow.enhance === true && promptParam ? (
            <EnhanceToggle
              enhance={form.enhance}
              onEnhanceChange={form.setEnhance}
              disabledReason={
                form.attachments.length > 0 || hasPictures(workflow, form.values)
                  ? "Not used with reference pictures"
                  : undefined
              }
            />
          ) : null}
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
