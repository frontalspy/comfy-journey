import type { PublicWorkflow } from "@comfy/shared";
import { useEffect, useRef, useState } from "react";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";
import { type FormValues, promptText, splitParams } from "../formValues";
import {
  balancedStrengths,
  chosenModifiers,
  modifiersParam,
  triggeredModifiers,
} from "../triggerWords";
import { useCreateFormState } from "./CreateFormProvider";

const TYPING_PAUSE_MS = 500;

interface Shown {
  workflowId: string | undefined;
  /**
   * The prompt when this workflow was shown (or its prompt restarted). It was not typed here, so
   * it adds nothing: a re-used result keeps exactly the LoRAs it was made with.
   */
  arrival: string;
  /** The LoRAs the last match added, for the Undo note. */
  added: string[];
}

export interface TriggerWords {
  /** LoRAs the last trigger-word match added that are still on, for the Undo note. */
  added: { id: string; label: string }[];
  /** Removes them and keeps them off for this prompt. */
  undo: () => void;
  /** The form's setValue, also remembering any LoRA the person takes off. */
  setSetting: (paramId: string, value: unknown) => void;
  /** Puts in a different prompt (saved, recent or enhanced): removals are forgotten. */
  replacePrompt: (text: string) => void;
}

interface TriggerWordsOptions {
  workflow: PublicWorkflow | undefined;
  values: FormValues;
  setValue: (paramId: string, value: unknown) => void;
}

/**
 * Adds a LoRA when its trigger words appear in the prompt, once typing pauses. Only adds: a LoRA
 * already on is left as it is, and one the person removed stays off until that workflow's prompt
 * starts over (cleared, sent, or replaced), even across workflow switches and other screens.
 */
export function useTriggerWords({ workflow, values, setValue }: TriggerWordsOptions): TriggerWords {
  const { dismissedModifiers } = useCreateFormState();
  const workflowId = workflow?.id;
  const param = modifiersParam(workflow);
  const prompt = promptText(workflow, values);
  const chosen = param ? chosenModifiers(values[param.id]) : [];
  const fresh: Shown = { workflowId, arrival: prompt, added: [] };
  const [shown, setShown] = useState<Shown>(fresh);
  const empty = prompt.trim() === "";

  // Another workflow, or a cleared (or sent) prompt, starts over.
  if (
    shown.workflowId !== workflowId ||
    (empty && (shown.arrival !== prompt || shown.added.length))
  ) {
    setShown(fresh);
  }

  useEffect(() => {
    if (empty && workflowId) dismissedModifiers.delete(workflowId);
  }, [empty, workflowId, dismissedModifiers]);

  // Keyed by workflow so a pause is matched to the workflow it was typed in.
  const typed = useDebouncedValue(`${workflowId ?? ""}\n${prompt}`, TYPING_PAUSE_MS);
  const latest = useRef({ param, chosen, shown, setValue });
  latest.current = { param, chosen, shown, setValue };

  useEffect(() => {
    const { param, chosen, shown, setValue } = latest.current;
    const cut = typed.indexOf("\n");
    const typedPrompt = typed.slice(cut + 1);
    const id = typed.slice(0, cut);
    if (!param || id !== shown.workflowId || typedPrompt === shown.arrival) return;
    const additions = triggeredModifiers({
      prompt: typedPrompt,
      param,
      chosen,
      dismissed: dismissedModifiers.get(id) ?? new Set(),
    });
    if (additions.length === 0) return;
    setValue(param.id, balancedStrengths(param, [...chosen, ...additions]));
    setShown((current) => ({ ...current, added: additions.map((entry) => entry.id) }));
  }, [typed, dismissedModifiers]);

  const on = new Set(chosen.map((entry) => entry.id));
  const added = shown.added.flatMap((id) => {
    const choice = param?.choices.find((candidate) => candidate.value === id);
    return choice && on.has(id) ? [{ id, label: choice.label }] : [];
  });

  function dismiss(ids: string[]): void {
    if (!workflowId || ids.length === 0) return;
    const set = dismissedModifiers.get(workflowId) ?? new Set<string>();
    for (const id of ids) set.add(id);
    dismissedModifiers.set(workflowId, set);
    setShown((current) => ({ ...current, added: current.added.filter((id) => !ids.includes(id)) }));
  }

  return {
    added,
    undo: () => {
      if (!param) return;
      const ids = added.map((entry) => entry.id);
      setValue(
        param.id,
        chosen.filter((entry) => !ids.includes(entry.id)),
      );
      dismiss(ids);
    },
    setSetting: (paramId, value) => {
      if (param && paramId === param.id) {
        const kept = new Set(chosenModifiers(value).map((entry) => entry.id));
        dismiss(chosen.filter((entry) => !kept.has(entry.id)).map((entry) => entry.id));
      }
      setValue(paramId, value);
    },
    replacePrompt: (text) => {
      if (!workflow) return;
      dismissedModifiers.delete(workflow.id);
      setShown({ ...fresh, arrival: "" });
      setValue(splitParams(workflow).prompt?.id ?? "prompt", text);
    },
  };
}
