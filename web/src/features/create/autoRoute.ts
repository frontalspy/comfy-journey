import type { PublicWorkflow, RoutePromptResponse } from "@comfy/shared";
import { fillPictures, pictureCapacity } from "./attachments";
import { carryValues, type FormValues, promptText } from "./formValues";
import { draftPartner } from "./mediaMode";
import {
  balancedStrengths,
  type ChosenModifier,
  chosenModifiers,
  modifiersParam,
  triggeredModifiers,
} from "./triggerWords";

export interface RoutedForm {
  workflow: PublicWorkflow;
  values: FormValues;
}

/**
 * The workflow the route result points at, or its quick-draft partner when drafts are wanted and
 * the partner can take the attached pictures (otherwise the pictures win and the full one is used).
 */
export function routedWorkflow(
  route: RoutePromptResponse,
  workflows: readonly PublicWorkflow[],
  quickDraft: boolean,
  pictureCount = 0,
): PublicWorkflow | undefined {
  const full = workflows.find((candidate) => candidate.id === route.workflowId);
  if (!full || full.draftOf) return undefined;
  const draft = quickDraft ? draftPartner(workflows, full) : undefined;
  return draft && pictureCapacity(draft) >= pictureCount ? draft : full;
}

/**
 * The LoRAs for the routed workflow: those already chosen, then any whose trigger words are in the
 * prompt (the person's own words come first), then the model's suggestions, never past the limit or
 * a dismissed one. Strengths are lowered when several are on.
 */
function withModifiers(
  workflow: PublicWorkflow,
  values: FormValues,
  suggested: readonly ChosenModifier[],
  dismissed: ReadonlySet<string> | undefined,
): FormValues {
  const param = modifiersParam(workflow);
  if (!param) return values;
  const next = [...chosenModifiers(values[param.id])];
  next.push(
    ...triggeredModifiers({
      prompt: promptText(workflow, values),
      param,
      chosen: next,
      dismissed: dismissed ?? new Set(),
    }),
  );
  for (const { id, strength } of suggested) {
    const known = param.choices.some((choice) => choice.value === id);
    if (!known || dismissed?.has(id) || next.some((entry) => entry.id === id)) continue;
    if (next.length >= param.maxCount) break;
    next.push({ id, strength });
  }
  return { ...values, [param.id]: balancedStrengths(param, next) };
}

/**
 * The form to submit once the router has answered: the routed workflow with the prompt and shared
 * settings carried over and the suggested LoRAs added. Undefined when the answer names a workflow
 * this person cannot use, so the caller submits what is on screen.
 */
export function applyRoute(input: {
  route: RoutePromptResponse;
  workflows: readonly PublicWorkflow[];
  current: PublicWorkflow;
  currentValues: FormValues;
  remembered: (workflowId: string) => unknown;
  quickDraft: boolean;
  dismissed: (workflowId: string) => ReadonlySet<string> | undefined;
  /** Pictures attached in the prompt bar, placed into the routed workflow's picture slots. */
  attachments?: readonly string[];
}): RoutedForm | undefined {
  const target = routedWorkflow(
    input.route,
    input.workflows,
    input.quickDraft,
    input.attachments?.length ?? 0,
  );
  if (!target?.available) return undefined;
  const carried =
    target.id === input.current.id
      ? input.currentValues
      : carryValues(input.current, input.currentValues, target, input.remembered(target.id));
  const withLoras = withModifiers(
    target,
    carried,
    input.route.modifiers,
    input.dismissed(target.id),
  );
  return {
    workflow: target,
    values: input.attachments?.length
      ? fillPictures(target, withLoras, input.attachments)
      : withLoras,
  };
}
