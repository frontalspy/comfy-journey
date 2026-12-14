import type { PublicWorkflow } from "@comfy/shared";
import { useId } from "react";

interface WorkflowSelectProps {
  workflows: PublicWorkflow[];
  selectedWorkflowId: string;
  onSelectWorkflow: (workflowId: string) => void;
}

/** The workflow switcher under the Create bar; unavailable workflows are listed but disabled. */
export function WorkflowSelect({
  workflows,
  selectedWorkflowId,
  onSelectWorkflow,
}: WorkflowSelectProps) {
  const id = useId();
  return (
    <div className="workflow-pick">
      <label className="muted" htmlFor={id}>
        Workflow
      </label>
      <select
        id={id}
        className="select"
        value={selectedWorkflowId}
        onChange={(event) => onSelectWorkflow(event.target.value)}
      >
        {workflows.map((candidate) => (
          <option
            key={candidate.id}
            value={candidate.id}
            disabled={!candidate.available}
            title={candidate.unavailableReason ?? candidate.description}
          >
            {candidate.available ? candidate.name : `${candidate.name} (unavailable)`}
          </option>
        ))}
      </select>
    </div>
  );
}
