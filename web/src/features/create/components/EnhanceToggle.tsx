import { useId } from "react";

interface EnhanceToggleProps {
  enhance: boolean;
  onEnhanceChange: (enhance: boolean) => void;
  /** When set, the toggle is off and this says why (a picture is attached). */
  disabledReason?: string;
}

/** The Enhance prompt chip under the prompt bar: the server rewrites the prompt before the job runs. */
export function EnhanceToggle({ enhance, onEnhanceChange, disabledReason }: EnhanceToggleProps) {
  const hintId = useId();
  const hint =
    disabledReason ??
    "Rewrites your prompt for the chosen model before the job runs, and keeps your original";
  return (
    <div className="workflow-pick">
      <button
        type="button"
        className="chip"
        aria-pressed={enhance}
        aria-describedby={hintId}
        title={hint}
        disabled={disabledReason !== undefined}
        onClick={() => onEnhanceChange(!enhance)}
      >
        Enhance prompt
      </button>
      {disabledReason ? (
        <span id={hintId} className="muted">
          {disabledReason}
        </span>
      ) : (
        <span id={hintId} hidden>
          {hint}
        </span>
      )}
    </div>
  );
}
