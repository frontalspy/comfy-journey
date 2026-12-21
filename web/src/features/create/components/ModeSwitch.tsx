import type { PublicWorkflow } from "@comfy/shared";
import { firstWorkflowOfMode, MEDIA_MODES, type MediaMode, modeOfKind } from "../mediaMode";

interface ModeSwitchProps {
  workflows: PublicWorkflow[];
  mode: MediaMode;
  /** Whether Auto should use quick-draft workflows where they exist. */
  quickDraft: boolean;
  onSelectWorkflow: (workflowId: string) => void;
  onQuickDraftChange: (quickDraft: boolean) => void;
}

/** The Images / Videos switch, and Quick draft where the mode has a draft workflow. */
export function ModeSwitch({
  workflows,
  mode,
  quickDraft,
  onSelectWorkflow,
  onQuickDraftChange,
}: ModeSwitchProps) {
  const modes = MEDIA_MODES.filter((entry) => firstWorkflowOfMode(workflows, entry.mode));
  const hasDraft = workflows.some(
    (workflow) => workflow.draftOf && modeOfKind(workflow.kind) === mode,
  );
  if (modes.length < 2 && !hasDraft) return null;
  return (
    <div className="workflow-pick">
      {modes.length > 1 ? (
        <fieldset className="chips mode-pick">
          <legend className="sr-only">Make</legend>
          {modes.map((entry) => (
            <button
              key={entry.mode}
              type="button"
              className="chip"
              aria-pressed={entry.mode === mode}
              onClick={() => {
                const next = firstWorkflowOfMode(workflows, entry.mode);
                if (next && entry.mode !== mode) onSelectWorkflow(next.id);
              }}
            >
              {entry.label}
            </button>
          ))}
        </fieldset>
      ) : null}
      {hasDraft ? (
        <button
          type="button"
          className="chip"
          aria-pressed={quickDraft}
          title="Faster and rougher: for trying ideas quickly"
          onClick={() => onQuickDraftChange(!quickDraft)}
        >
          Quick draft
        </button>
      ) : null}
    </div>
  );
}
