import type { PublicParam, PublicWorkflow } from "@comfy/shared";

export type ModifiersDefinition = Extract<PublicParam, { type: "modifiers" }>;

export interface ChosenModifier {
  id: string;
  strength: number;
}

/** Shorter trigger words ("a", "xl") would match far too often, so they never count. */
const MIN_TRIGGER_LENGTH = 3;

// shortcut: only the first modifiers param is considered; upgrade if a manifest ever has two.
/** The workflow's LoRA menu, if it has one. */
export function modifiersParam(
  workflow: PublicWorkflow | undefined,
): ModifiersDefinition | undefined {
  return workflow?.params.find((param): param is ModifiersDefinition => param.type === "modifiers");
}

/** The chosen list in a form value; anything malformed reads as none. */
export function chosenModifiers(value: unknown): ChosenModifier[] {
  return Array.isArray(value) ? (value as ChosenModifier[]) : [];
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/**
 * Whether `prompt` contains `word` as a whole word or phrase: case-insensitive, not inside another
 * word, any run of spaces between a phrase's words. Words under 3 characters never match.
 */
export function containsTrigger(prompt: string, word: string): boolean {
  const parts = word.trim().split(/\s+/).filter(Boolean);
  if (parts.join(" ").length < MIN_TRIGGER_LENGTH) return false;
  const body = parts.map(escapeRegExp).join("\\s+");
  return new RegExp(`(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])`, "iu").test(prompt);
}

interface TriggerInput {
  prompt: string;
  /** The menu as this person sees it (NSFW choices already removed when hidden). */
  param: ModifiersDefinition;
  chosen: readonly ChosenModifier[];
  /** Ids the person removed since this prompt started: never added again. */
  dismissed: ReadonlySet<string>;
}

/**
 * LoRAs whose trigger words are in the prompt and that may be added: not already on, not
 * dismissed, within maxCount, at the default strength, in menu order. Append them; never remove.
 */
export function triggeredModifiers({
  prompt,
  param,
  chosen,
  dismissed,
}: TriggerInput): ChosenModifier[] {
  const room = param.maxCount - chosen.length;
  if (room <= 0) return [];
  const present = new Set(chosen.map((entry) => entry.id));
  return param.choices
    .filter((choice) => !present.has(choice.value) && !dismissed.has(choice.value))
    .filter((choice) => (choice.triggerWords ?? []).some((word) => containsTrigger(prompt, word)))
    .slice(0, room)
    .map((choice) => ({ id: choice.value, strength: recommendedStrength(param, choice.value) }));
}

/** The strength a LoRA works best at (its own, else the workflow's default), within the range. */
export function recommendedStrength(param: ModifiersDefinition, id: string): number {
  const { min, max, default: base } = param.strength;
  const wanted = param.choices.find((choice) => choice.value === id)?.strength ?? base;
  return Math.min(max, Math.max(min, wanted));
}

/**
 * Several LoRAs at full strength over-cook a picture, so while more than one is on, each one still
 * at its recommended strength is lowered to that / sqrt(count), in whole steps and never below the
 * minimum. A strength the person set (anything else) is left alone.
 */
export function balancedStrengths(
  param: ModifiersDefinition,
  chosen: readonly ChosenModifier[],
): ChosenModifier[] {
  const { min, step } = param.strength;
  const shrink = 1 / Math.sqrt(Math.max(1, chosen.length));
  return chosen.map((entry) => {
    const recommended = recommendedStrength(param, entry.id);
    if (entry.strength !== recommended) return entry;
    const scaled = Math.max(min, Math.round((recommended * shrink) / step) * step);
    return { ...entry, strength: Number(scaled.toFixed(4)) };
  });
}

/** Display names of the LoRAs that are on, in order; unknown ids are skipped. */
export function modifierLabels(param: ModifiersDefinition | undefined, value: unknown): string[] {
  if (!param) return [];
  return chosenModifiers(value).flatMap((entry) => {
    const choice = param.choices.find((candidate) => candidate.value === entry.id);
    return choice ? [choice.label] : [];
  });
}
