import type { PublicWorkflow } from "@comfy/shared";
import { useState } from "react";
import { Icon } from "../../../components/Icon";
import { ModalDialog } from "../../../components/ModalDialog";
import type { FormValues } from "../formValues";
import type { StylePreset } from "../promptLibrary";
import { EnhancePrompt } from "./EnhancePrompt";
import { RecentPrompts } from "./RecentPrompts";
import { SavedPrompts } from "./SavedPrompts";
import { StylePresets } from "./StylePresets";

type Section = "recent" | "saved" | "presets";

const SECTIONS: readonly { id: Section; label: string }[] = [
  { id: "recent", label: "Recent" },
  { id: "saved", label: "Saved" },
  { id: "presets", label: "Presets" },
];

interface PromptsSheetProps {
  open: boolean;
  onClose: () => void;
  workflows: PublicWorkflow[];
  workflow: PublicWorkflow;
  values: FormValues;
  /** The text in the prompt box, or undefined when this workflow has no prompt (an upscaler). */
  prompt: string | undefined;
  onPromptChange: (prompt: string) => void;
  onApplyPreset: (preset: StylePreset) => void;
  enhanceAvailable: boolean;
}

/** Recent and saved prompts, style presets and Enhance: one sheet behind the Create bar. */
export function PromptsSheet({
  open,
  onClose,
  workflows,
  workflow,
  values,
  prompt,
  onPromptChange,
  onApplyPreset,
  enhanceAvailable,
}: PromptsSheetProps) {
  const [section, setSection] = useState<Section>("recent");
  // Without a prompt box only presets make sense.
  const shown = prompt === undefined ? "presets" : section;

  function pickPrompt(text: string): void {
    onPromptChange(text);
    onClose();
  }

  return (
    <ModalDialog open={open} onClose={onClose} label="Prompts and presets" className="sheet">
      <div className="sheet-head">
        <h2>Prompts &amp; presets</h2>
        <button type="button" className="icon-btn" aria-label="Close prompts" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="sheet-body">
        {enhanceAvailable && prompt !== undefined ? (
          <EnhancePrompt
            prompt={prompt}
            workflowKind={workflow.kind}
            workflowId={workflow.id}
            values={values}
            onAcceptSuggestion={pickPrompt}
          />
        ) : null}
        {prompt !== undefined ? (
          <fieldset className="chips" aria-label="Show">
            {SECTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className="chip"
                aria-pressed={shown === option.id}
                onClick={() => setSection(option.id)}
              >
                {option.label}
              </button>
            ))}
          </fieldset>
        ) : null}
        <div className="stack">
          {shown === "recent" ? <RecentPrompts onUsePrompt={pickPrompt} /> : null}
          {shown === "saved" ? (
            <SavedPrompts prompt={prompt ?? ""} onUsePrompt={pickPrompt} />
          ) : null}
          {shown === "presets" ? (
            <StylePresets
              workflows={workflows}
              workflow={workflow}
              values={values}
              onApplyPreset={(preset) => {
                onApplyPreset(preset);
                onClose();
              }}
            />
          ) : null}
        </div>
      </div>
    </ModalDialog>
  );
}
