import type { PublicParam, PublicWorkflow } from "@comfy/shared";
import { Fragment } from "react";
import { Icon } from "../../../components/Icon";
import { ModalDialog } from "../../../components/ModalDialog";
import { activeAspect, aspectOptions, type FormValues, splitParams } from "../formValues";
import { GenerationSwitches, type SwitchState } from "./GenerationSwitches";
import { ParamField } from "./params/ParamField";

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  workflow: PublicWorkflow;
  values: FormValues;
  onChange: (paramId: string, value: unknown) => void;
  /** A parameter the Create bar already handles, so it is not repeated here. */
  hiddenParamId?: string;
  quickDraft?: SwitchState;
  enhance?: SwitchState;
  /** Given when a voice line can be generated: offered under the voice clip. */
  onMakeVoiceLine?: () => void;
}

/** Size, count and every other setting: a popover on desktop, a bottom sheet on a phone. */
export function SettingsDialog({
  open,
  onClose,
  workflow,
  values,
  onChange,
  hiddenParamId,
  quickDraft,
  enhance,
  onMakeVoiceLine,
}: SettingsDialogProps) {
  const split = splitParams(workflow);
  const aspects = split.width && split.height ? aspectOptions(split.width, split.height) : [];
  const width = Number(values.width);
  const height = Number(values.height);
  const active = activeAspect(aspects, width, height);
  const shown = split.rest.filter((param) => param.id !== hiddenParamId);
  const basic = shown.filter((param) => !param.advanced);
  const advanced = shown.filter((param) => param.advanced);
  const field = (param: PublicParam) => (
    <Fragment key={param.id}>
      <ParamField param={param} value={values[param.id]} onChange={(v) => onChange(param.id, v)} />
      {param.type === "audio" && onMakeVoiceLine ? (
        <button type="button" className="btn btn-small" onClick={onMakeVoiceLine}>
          Make a voice line
        </button>
      ) : null}
    </Fragment>
  );

  return (
    <ModalDialog open={open} onClose={onClose} label="Settings" className="sheet">
      <div className="sheet-head">
        <h2>Settings</h2>
        <button type="button" className="icon-btn" aria-label="Close settings" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="sheet-body">
        <GenerationSwitches quickDraft={quickDraft} enhance={enhance} />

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
