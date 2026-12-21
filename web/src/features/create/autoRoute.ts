import type { PublicParam, PublicWorkflow, RoutePromptResponse } from "@comfy/shared";
import { fillPictures } from "./attachments";
import { carryValues, type FormValues } from "./formValues";
import { draftPartner } from "./mediaMode";

type ModifiersParam = Extract<PublicParam, { type: "modifiers" }>;

export interface RoutedForm {
  workflow: PublicWorkflow;
  values: FormValues;
}

/** The workflow the route result points at, or its quick-draft partner when drafts are wanted. */
export function routedWorkflow(
  route: RoutePromptResponse,
  workflows: readonly PublicWorkflow[],
  quickDraft: boolean,
): PublicWorkflow | undefined {
  const full = workflows.find((candidate) => candidate.id === route.workflowId);
  if (!full || full.draftOf) return undefined;
  return (quickDraft ? draftPartner(workflows, full) : undefined) ?? full;
}

/** Adds the suggested LoRAs to the ones already chosen, never past the limit or a dismissed one. */
function withSuggestedModifiers(
  workflow: PublicWorkflow,
  values: FormValues,
  ids: readonly string[],
  dismissed: ReadonlySet<string> | undefined,
): FormValues {
  const param = workflow.params.find((p): p is ModifiersParam => p.type === "modifiers");
  if (!param) return values;
  const chosen = Array.isArray(values[param.id])
    ? (values[param.id] as { id: string; strength: number }[])
    : [];
  const next = [...chosen];
  for (const id of ids) {
    const known = param.choices.some((choice) => choice.value === id);
    if (!known || dismissed?.has(id) || next.some((entry) => entry.id === id)) continue;
    if (next.length >= param.maxCount) break;
    next.push({ id, strength: param.strength.default });
  }
  return { ...values, [param.id]: next };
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
  const target = routedWorkflow(input.route, input.workflows, input.quickDraft);
  if (!target?.available) return undefined;
  const carried =
    target.id === input.current.id
      ? input.currentValues
      : carryValues(input.current, input.currentValues, target, input.remembered(target.id));
  const withLoras = withSuggestedModifiers(
    target,
    carried,
    input.route.modifierIds,
    input.dismissed(target.id),
  );
  return {
    workflow: target,
    values: input.attachments?.length
      ? fillPictures(target, withLoras, input.attachments)
      : withLoras,
  };
}
