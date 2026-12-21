import type { PublicWorkflow } from "@comfy/shared";
import { draftPartner, firstWorkflowOfMode, MEDIA_MODES, type MediaMode } from "../mediaMode";

interface ModeSwitchProps {
  workflows: PublicWorkflow[];
  workflow: PublicWorkflow;
  mode: MediaMode;
  onSelectWorkflow: (workflowId: string) => void;
}

/** The Images / Videos switch (and Quick draft, where the workflow has a draft partner). */
export function ModeSwitch({ workflows, workflow, mode, onSelectWorkflow }: ModeSwitchProps) {
  const modes = MEDIA_MODES.filter((entry) => firstWorkflowOfMode(workflows, entry.mode));
  const partner = draftPartner(workflows, workflow);
  if (modes.length < 2 && !partner) return null;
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
      {partner ? (
        <button
          type="button"
          className="chip"
          aria-pressed={Boolean(workflow.draftOf)}
          title="Faster and rougher: for trying ideas quickly"
          onClick={() => onSelectWorkflow(partner.id)}
        >
          Quick draft
        </button>
      ) : null}
    </div>
  );
}
