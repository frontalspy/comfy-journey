import type { PublicWorkflow } from "@comfy/shared";
import type { FormValues } from "../formValues";
import { useStoredList } from "../hooks/useStoredList";
import {
  newId,
  PRESETS_CAP,
  PRESETS_KEY,
  parsePresets,
  presetBlocker,
  presetValues,
  removeNamed,
  renameNamed,
  type StylePreset,
  saveNamed,
} from "../promptLibrary";
import { NamedItem } from "./NamedItem";
import { NameForm } from "./NameForm";

interface StylePresetsProps {
  workflows: PublicWorkflow[];
  workflow: PublicWorkflow;
  values: FormValues;
  onApplyPreset: (preset: StylePreset) => void;
}

/** A workflow and its settings under a name; applying one keeps the prompt, seed and pictures. */
export function StylePresets({ workflows, workflow, values, onApplyPreset }: StylePresetsProps) {
  const presets = useStoredList(PRESETS_KEY, parsePresets);
  const workflowName = (id: string): string =>
    workflows.find((candidate) => candidate.id === id)?.name ?? id;

  function save(name: string): string | undefined {
    const entry: StylePreset = {
      id: newId(),
      name,
      workflowId: workflow.id,
      values: presetValues(workflow, values),
    };
    if (presets.update((list) => saveNamed(list, entry, PRESETS_CAP))) return undefined;
    return `You have ${PRESETS_CAP} presets. Delete one first.`;
  }

  return (
    <>
      <NameForm
        inputLabel="Save the current settings as"
        submitLabel="Save"
        hint={`${workflow.name} and its settings; not the prompt, seed or pictures.`}
        onSubmitName={save}
      />
      {presets.items.length === 0 ? (
        <p className="field-hint">
          No presets yet. Save settings you like to switch back in one tap.
        </p>
      ) : (
        <ul className="list" aria-label="Style presets">
          {presets.items.map((preset) => (
            <NamedItem
              key={preset.id}
              name={preset.name}
              detail={workflowName(preset.workflowId)}
              blocker={presetBlocker(preset, workflows)}
              onUse={() => onApplyPreset(preset)}
              onRename={(name) => {
                presets.update((list) => renameNamed(list, preset.id, name));
                return undefined;
              }}
              onDelete={() => presets.update((list) => removeNamed(list, preset.id))}
            />
          ))}
        </ul>
      )}
    </>
  );
}
