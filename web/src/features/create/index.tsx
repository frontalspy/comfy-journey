import { useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { QueryBoundary } from "../../components/QueryBoundary";
import { useSystem } from "../activity/hooks/useSystem";
import { Feed } from "./components/Feed";
import { ImageInputBar } from "./components/ImageInputBar";
import { PromptBar } from "./components/PromptBar";
import { SettingsDialog } from "./components/SettingsDialog";
import { WorkflowSelect } from "./components/WorkflowSelect";
import { splitParams } from "./formValues";
import { useCreateForm } from "./hooks/useCreateForm";

/** Create: the prompt bar pinned on top, the result feed below. */
export function CreateScreen() {
  const form = useCreateForm();
  const system = useSystem();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { workflow } = form;
  // A workflow with no prompt (an upscaler) starts from a picture instead.
  const imageParam =
    workflow && !splitParams(workflow).prompt
      ? workflow.params.find((param) => param.type === "image")
      : undefined;
  const canSwitch = form.workflows.length > 1;
  // The switcher already names the workflow, so the summary does not repeat it.
  const summary = summaryLine(form.values, canSwitch ? undefined : workflow?.name);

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
              blocker={form.blocker}
              submitting={form.submitting}
              submitLabel={workflow.kind === "upscale" ? "Upscale" : "Create"}
              summary={summary}
            />
          ) : (
            <PromptBar
              prompt={String(form.values[splitParams(workflow).prompt?.id ?? ""] ?? "")}
              placeholder={"Describe what you want to see…"}
              onPromptChange={(text) =>
                form.setValue(splitParams(workflow).prompt?.id ?? "prompt", text)
              }
              onSubmit={() => void form.submit()}
              onOpenSettings={() => setSettingsOpen(true)}
              blocker={form.blocker}
              submitting={form.submitting}
              summary={summary}
            />
          )}
          {canSwitch ? (
            <WorkflowSelect
              workflows={form.workflows}
              selectedWorkflowId={workflow.id}
              onSelectWorkflow={form.selectWorkflow}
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
            onChange={form.setValue}
            hiddenParamId={imageParam?.id}
          />
          <Feed />
        </>
      )}
    </QueryBoundary>
  );
}

function summaryLine(values: Record<string, unknown>, workflowName: string | undefined): string {
  const { width, height, batch, megapixels } = values;
  return [
    workflowName,
    typeof width === "number" && typeof height === "number" ? `${width} × ${height}` : "",
    typeof batch === "number" && batch > 1 ? `${batch} images` : "",
    typeof megapixels === "number" ? `${megapixels} megapixels` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
