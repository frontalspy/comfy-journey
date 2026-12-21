import type { PublicWorkflow } from "@comfy/shared";
import { useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { QueryBoundary } from "../../components/QueryBoundary";
import { useSystem } from "../activity/hooks/useSystem";
import { Feed } from "./components/Feed";
import { ImageInputBar } from "./components/ImageInputBar";
import { ModeSwitch } from "./components/ModeSwitch";
import { PromptBar } from "./components/PromptBar";
import { PromptsSheet } from "./components/PromptsSheet";
import { SettingsDialog } from "./components/SettingsDialog";
import { TriggerNote } from "./components/TriggerNote";
import { type FormValues, promptText, splitParams } from "./formValues";
import { useCreateForm } from "./hooks/useCreateForm";
import { useTriggerWords } from "./hooks/useTriggerWords";
import { modeOfKind } from "./mediaMode";
import { modifierLabels, modifiersParam } from "./triggerWords";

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
  const summary = summaryLine(workflow, form.values);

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
              notice={<TriggerNote added={triggers.added} onUndo={triggers.undo} />}
              attachedIds={form.attachments}
              onAttachedIdsChange={form.setAttachments}
            />
          )}
          <ModeSwitch
            workflows={form.workflows}
            mode={mode}
            quickDraft={form.quickDraft}
            onSelectWorkflow={form.selectWorkflow}
            onQuickDraftChange={form.setQuickDraft}
          />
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
            prompt={promptText(workflow, form.values)}
            suggestAvailable={enhanceAvailable}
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

function summaryLine(workflow: PublicWorkflow | undefined, values: FormValues): string {
  const { width, height, batch, megapixels } = values;
  const param = modifiersParam(workflow);
  const loras = modifierLabels(param, param ? values[param.id] : undefined);
  return [
    workflow?.name,
    typeof width === "number" && typeof height === "number" ? `${width} × ${height}` : "",
    typeof batch === "number" && batch > 1 ? `${batch} images` : "",
    typeof megapixels === "number" ? `${megapixels} megapixels` : "",
    loras.length > 0 ? `+ ${loras.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
