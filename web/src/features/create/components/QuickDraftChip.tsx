import type { PublicWorkflow } from "@comfy/shared";
import { type MediaMode, modeOfKind } from "../mediaMode";

interface QuickDraftChipProps {
  workflows: PublicWorkflow[];
  mode: MediaMode;
  /** Whether Auto should use quick-draft workflows where they exist. */
  quickDraft: boolean;
  onQuickDraftChange: (quickDraft: boolean) => void;
}

/** The Quick draft chip under the prompt bar, shown where the mode has a draft workflow. */
export function QuickDraftChip({
  workflows,
  mode,
  quickDraft,
  onQuickDraftChange,
}: QuickDraftChipProps) {
  const hasDraft = workflows.some(
    (workflow) => workflow.draftOf && modeOfKind(workflow.kind) === mode,
  );
  if (!hasDraft) return null;
  return (
    <div className="workflow-pick">
      <button
        type="button"
        className="chip"
        aria-pressed={quickDraft}
        title="Faster and rougher: for trying ideas quickly"
        onClick={() => onQuickDraftChange(!quickDraft)}
      >
        Quick draft
      </button>
    </div>
  );
}
