import type { PublicParam } from "@comfy/shared";
import type { LlmConfig } from "../config.js";
import { HttpError } from "../core/kit/index.js";
import { chatCompletion, withoutThinking } from "./llm.js";

const MAX_TOKENS = 400;

type ModifierChoice = Extract<PublicParam, { type: "modifiers" }>["choices"][number];

/** What the model may see of a choice: never its file name or nsfw flag. */
export interface ChoiceForModel {
  value: string;
  label: string;
  description?: string;
  triggerWords?: string[];
  tips?: string;
}

/** The choices this person may be offered, stripped to what the model is told. */
export function choicesForModel(
  choices: readonly ModifierChoice[],
  nsfwVisible: boolean,
): ChoiceForModel[] {
  return choices
    .filter((choice) => nsfwVisible || !choice.nsfw)
    .map(({ value, label, description, triggerWords, tips }) => ({
      value,
      label,
      description,
      triggerWords,
      tips,
    }));
}

/** Each id with the strength its LoRA recommends (else the workflow's default), within the range. */
export function withRecommendedStrengths(
  param: Extract<PublicParam, { type: "modifiers" }>,
  ids: readonly string[],
): { id: string; strength: number }[] {
  const { min, max, default: base } = param.strength;
  return ids.map((id) => {
    const wanted = param.choices.find((choice) => choice.value === id)?.strength ?? base;
    return { id, strength: Math.min(max, Math.max(min, wanted)) };
  });
}

function systemPrompt(choices: readonly ChoiceForModel[], maxCount: number): string {
  return [
    "You pick add-ons (LoRAs) for an image generation prompt.",
    `Pick the ones that clearly fit the user's prompt, at most ${maxCount}.`,
    "Each add-on may have tips: follow them, for example do not pick two add-ons that a tip says clash.",
    'Answer with a JSON array of their values only, for example ["a-value"]. If none fit, answer [].',
    "Use only values from this list:",
    JSON.stringify(choices),
  ].join("\n");
}

/**
 * The ids in the model's answer: thinking and code fences ignored, the first JSON array read, then
 * kept only if allowed, deduped and capped. Undefined when the answer holds no JSON array.
 */
export function parseSuggestedIds(
  text: string,
  allowed: ReadonlySet<string>,
  maxCount: number,
): string[] | undefined {
  // Values are slugs, so the first "]" closes the array.
  const match = /\[[\s\S]*?\]/.exec(withoutThinking(text));
  if (!match) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) return undefined;
  const ids = parsed
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => allowed.has(item));
  return [...new Set(ids)].slice(0, maxCount);
}

/** Asks the configured model which of `choices` fit `prompt`. Throws only HttpError. */
export async function suggestModifiers(
  llm: LlmConfig,
  input: { prompt: string; choices: ChoiceForModel[]; maxCount: number },
  cancel: AbortSignal,
): Promise<string[]> {
  const content = await chatCompletion(
    llm,
    {
      system: systemPrompt(input.choices, input.maxCount),
      user: input.prompt,
      maxTokens: MAX_TOKENS,
    },
    cancel,
  );
  const allowed = new Set(input.choices.map((choice) => choice.value));
  const ids = parseSuggestedIds(content, allowed, input.maxCount);
  if (!ids) throw new HttpError(502, "The language model sent an unexpected answer.");
  return ids;
}
