import { useId } from "react";

export interface SwitchState {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** When set, the switch is off and locked, and this says why. */
  disabledReason?: string;
}

interface GenerationSwitchesProps {
  /** Left out where the current kind has no quick-draft workflow. */
  quickDraft?: SwitchState;
  /** Left out where the workflow, or the server, cannot enhance a prompt. */
  enhance?: SwitchState;
}

interface SwitchRowProps {
  label: string;
  hint: string;
  state: SwitchState;
}

function SwitchRow({ label, hint, state }: SwitchRowProps) {
  const id = useId();
  const locked = state.disabledReason !== undefined;
  return (
    <div className="field">
      <label className="switch" htmlFor={id}>
        <span className="field-label">{label}</span>
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={state.checked && !locked}
          aria-checked={state.checked && !locked}
          disabled={locked}
          aria-describedby={`${id}-hint`}
          onChange={(event) => state.onChange(event.target.checked)}
        />
      </label>
      <p className="field-hint" id={`${id}-hint`}>
        {state.disabledReason ?? hint}
      </p>
    </div>
  );
}

/** The Quick draft and Enhance prompt switches at the top of Settings. */
export function GenerationSwitches({ quickDraft, enhance }: GenerationSwitchesProps) {
  return (
    <>
      {quickDraft ? (
        <SwitchRow
          label="Quick draft"
          hint="Faster and rougher, from text only."
          state={quickDraft}
        />
      ) : null}
      {enhance ? (
        <SwitchRow
          label="Enhance prompt"
          hint="Rewrites your prompt for the model. Your original is kept."
          state={enhance}
        />
      ) : null}
    </>
  );
}
