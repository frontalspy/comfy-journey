import type { PublicParam, PublicWorkflow } from "@comfy/shared";
import { coerceValue, type FormValues, mergeValues, splitParams } from "./formValues";

/** Browser-only prompt help: history, saved prompts and style presets in localStorage. */
export const HISTORY_KEY = "comfy.promptHistory";
export const SAVED_KEY = "comfy.savedPrompts";
export const PRESETS_KEY = "comfy.stylePresets";

export const HISTORY_CAP = 50;
export const SAVED_CAP = 100;
export const PRESETS_CAP = 50;
export const MAX_NAME_LENGTH = 60;
/** The server's own ceiling for a prompt (LIMITS.maxPromptLength). */
const MAX_PROMPT_LENGTH = 6000;

interface Named {
  id: string;
  name: string;
}

export interface SavedPrompt extends Named {
  prompt: string;
}

export interface StylePreset extends Named {
  workflowId: string;
  /** Raw settings; re-validated against the live workflow whenever applied. */
  values: FormValues;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= max;

/** A trimmed name, or undefined when it is empty or too long. */
export function cleanName(text: string): string | undefined {
  const name = text.trim();
  return isText(name, MAX_NAME_LENGTH) ? name : undefined;
}

export function newId(): string {
  // Not crypto.randomUUID: that needs a secure context, and the app may be served over plain http.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Newest first, no repeats, at most HISTORY_CAP. */
export function addToHistory(history: readonly string[], prompt: string): string[] {
  const text = prompt.trim();
  if (!isText(text, MAX_PROMPT_LENGTH)) return [...history];
  return [text, ...history.filter((entry) => entry !== text)].slice(0, HISTORY_CAP);
}

/** Adds an entry first, replacing one with the same name; undefined when the list is full. */
export function saveNamed<T extends Named>(
  list: readonly T[],
  entry: T,
  cap: number,
): T[] | undefined {
  const key = entry.name.toLowerCase();
  const rest = list.filter((item) => item.name.toLowerCase() !== key);
  return rest.length >= cap ? undefined : [entry, ...rest];
}

export function renameNamed<T extends Named>(list: readonly T[], id: string, name: string): T[] {
  return list.map((item) => (item.id === id ? { ...item, name } : item));
}

export function removeNamed<T extends Named>(list: readonly T[], id: string): T[] {
  return list.filter((item) => item.id !== id);
}

// --- Validation of what was read back from storage (untrusted) ---

export function parseHistory(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter((entry) => isText(entry, MAX_PROMPT_LENGTH));
  return [...new Set(valid)].slice(0, HISTORY_CAP);
}

function parseList<T extends Named>(
  raw: unknown,
  cap: number,
  parseEntry: (entry: Record<string, unknown>, named: Named) => T | undefined,
): T[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const result: T[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || !isText(entry.id, 64) || !isText(entry.name, MAX_NAME_LENGTH)) continue;
    if (seen.has(entry.id)) continue;
    const parsed = parseEntry(entry, { id: entry.id, name: entry.name });
    if (!parsed) continue;
    seen.add(entry.id);
    result.push(parsed);
  }
  return result.slice(0, cap);
}

export function parseSaved(raw: unknown): SavedPrompt[] | undefined {
  return parseList(raw, SAVED_CAP, (entry, named) =>
    isText(entry.prompt, MAX_PROMPT_LENGTH) ? { ...named, prompt: entry.prompt } : undefined,
  );
}

export function parsePresets(raw: unknown): StylePreset[] | undefined {
  return parseList(raw, PRESETS_CAP, (entry, named) =>
    isText(entry.workflowId, 64) && isRecord(entry.values)
      ? { ...named, workflowId: entry.workflowId, values: entry.values }
      : undefined,
  );
}

// --- Style presets ---

const NEVER_IN_PRESET = new Set<PublicParam["type"]>(["seed", "image", "images"]);

/** Every setting a preset carries: all but the prompt, the seed and pictures. */
function presetParams(workflow: PublicWorkflow): PublicParam[] {
  const promptId = splitParams(workflow).prompt?.id;
  return workflow.params.filter(
    (param) => param.id !== promptId && !NEVER_IN_PRESET.has(param.type),
  );
}

export function presetValues(workflow: PublicWorkflow, values: FormValues): FormValues {
  return Object.fromEntries(presetParams(workflow).map((param) => [param.id, values[param.id]]));
}

/** Why a preset cannot be applied right now, or undefined when it can. */
export function presetBlocker(
  preset: StylePreset,
  workflows: readonly PublicWorkflow[],
): string | undefined {
  const workflow = workflows.find((candidate) => candidate.id === preset.workflowId);
  if (!workflow) return "Its workflow is no longer installed.";
  if (!workflow.available) return workflow.unavailableReason ?? "Its workflow is not available.";
  return undefined;
}

/**
 * The workflow's values with the preset laid over them, each re-validated against the live
 * workflow. The seed and pictures stay as remembered; the prompt becomes `prompt` when given.
 */
export function applyPreset(input: {
  workflow: PublicWorkflow;
  preset: StylePreset;
  remembered: unknown;
  prompt: string | undefined;
}): FormValues {
  const { workflow, preset, prompt } = input;
  const values = mergeValues(workflow, input.remembered);
  for (const param of presetParams(workflow)) {
    if (Object.hasOwn(preset.values, param.id)) {
      values[param.id] = coerceValue(param, preset.values[param.id]);
    }
  }
  const promptId = splitParams(workflow).prompt?.id;
  if (promptId && prompt !== undefined) values[promptId] = prompt;
  return values;
}
