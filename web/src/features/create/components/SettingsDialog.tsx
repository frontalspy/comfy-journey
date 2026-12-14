import type { PublicParam, PublicWorkflow } from "@comfy/shared";
import { Icon } from "../../../components/Icon";
import { ModalDialog } from "../../../components/ModalDialog";
import { activeAspect, aspectOptions, type FormValues, splitParams } from "../formValues";
import { ParamField } from "./params/ParamField";
import { SuggestModifiers } from "./SuggestModifiers";

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  workflow: PublicWorkflow;
  values: FormValues;
  onChange: (paramId: string, value: unknown) => void;
  /** A parameter the Create bar already handles, so it is not repeated here. */
  hiddenParamId?: string;
  /** The prompt text, for "Suggest LoRAs". */
  prompt: string;
  /** Whether the server has a language model to suggest LoRAs with. */
  suggestAvailable: boolean;
}

/** Size, count and every other setting: a popover on desktop, a bottom sheet on a phone. */
export function SettingsDialog({
  open,
  onClose,
  workflow,
  values,
  onChange,
  hiddenParamId,
  prompt,
  suggestAvailable,
}: SettingsDialogProps) {
  const split = splitParams(workflow);
  const aspects = split.width && split.height ? aspectOptions(split.width, split.height) : [];
  const width = Number(values.width);
  const height = Number(values.height);
  const active = activeAspect(aspects, width, height);
  const shown = split.rest.filter((param) => param.id !== hiddenParamId);
  const basic = shown.filter((param) => !param.advanced);
  const advanced = shown.filter((param) => param.advanced);
  const field = (param: PublicParam) => {
    const input = (
      <ParamField
        key={param.id}
        param={param}
        value={values[param.id]}
        onChange={(v) => onChange(param.id, v)}
      />
    );
    if (param.type !== "modifiers") return input;
    // The LoRA section also offers suggestions from the language model.
    return (
      <div key={param.id} className="stack">
        {input}
        <SuggestModifiers
          available={suggestAvailable}
          prompt={prompt}
          workflowId={workflow.id}
          param={param}
          value={values[param.id]}
          onChange={(v) => onChange(param.id, v)}
        />
      </div>
    );
  };

  return (
    <ModalDialog open={open} onClose={onClose} label="Settings" className="sheet">
      <div className="sheet-head">
        <h2>Settings</h2>
        <button type="button" className="icon-btn" aria-label="Close settings" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="sheet-body">
        {/* The workflow itself is picked under the Create bar. */}
        {workflow.description ? <p className="field-hint">{workflow.description}</p> : null}

        {split.width && split.height ? (
          <fieldset className="field" aria-labelledby="settings-aspect">
            <div className="field-label">
              <span id="settings-aspect">Aspect ratio</span>
              <span className="muted">
                {width} × {height}
              </span>
            </div>
            <div className="chips">
              {aspects.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  className="chip"
                  aria-pressed={active?.label === option.label}
                  onClick={() => {
                    onChange(split.width?.id ?? "width", option.width);
                    onChange(split.height?.id ?? "height", option.height);
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}

        {split.batch ? (
          <ParamField
            param={split.batch}
            value={values[split.batch.id]}
            onChange={(v) => onChange(split.batch?.id ?? "", v)}
          />
        ) : null}

        {basic.map(field)}

        {advanced.length > 0 ? (
          <details>
            <summary
              className="field-label"
              style={{ minHeight: 44, display: "flex", alignItems: "center" }}
            >
              Advanced
            </summary>
            <div className="stack" style={{ marginTop: 12 }}>
              {advanced.map(field)}
            </div>
          </details>
        ) : null}
      </div>
    </ModalDialog>
  );
}
