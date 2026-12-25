import type { EnhancePromptRequest, WorkflowKind, WorkflowManifest } from "@comfy/shared";
import type { LlmConfig } from "../config.js";
import { HttpError } from "../core/kit/index.js";
import {
  addsExplicitTerms,
  capImage,
  ensurePhrases,
  keepsNames,
  shouldSkip,
  validateVideo,
  wordCount,
} from "./guardrails.js";
import { GUIDE_SETTINGS, systemPromptFor, withAddonNotes } from "./guides.js";
import { chatCompletion, withoutThinking } from "./llm.js";

/** The longest suggestion returned; matches the longest prompt the route accepts. */
const MAX_SUGGESTION_CHARS = 4000;
const MAX_TOKENS = 400;

function systemPrompt(kind: WorkflowKind | undefined): string {
  const video = kind === "t2v" || kind === "i2v";
  return [
    `Rewrite the user's text into a richer prompt for a ${video ? "video" : "image"} generation model.`,
    "Keep its subject, people, objects and any requested text exactly as given; add no new subject.",
    video
      ? "Add concrete detail about setting, lighting, motion and camera movement."
      : "Add concrete detail about setting, lighting, composition, style and mood.",
    "Answer with the prompt text only: one paragraph under 120 words, no preamble, no markdown, no quotes.",
  ].join(" ");
}

const QUOTED = /^["'“‘`]([\s\S]*)["'”’`]$/;

/** Drops a reasoning model's thinking, then whitespace, code fences and quotes, then caps length. */
export function cleanSuggestion(text: string): string {
  let result = withoutThinking(text)
    .trim()
    .replace(/^```[\w-]*\s*\n/, "")
    .replace(/\n?```$/, "")
    .trim();
  for (let match = QUOTED.exec(result); match; match = QUOTED.exec(result)) {
    result = (match[1] ?? "").trim();
  }
  return result.slice(0, MAX_SUGGESTION_CHARS).trim();
}

/** Asks the configured model for a richer version of `input.prompt`. Throws only HttpError. */
export async function enhancePrompt(
  llm: LlmConfig,
  input: EnhancePromptRequest,
  cancel: AbortSignal,
): Promise<string> {
  const content = await chatCompletion(
    llm,
    { system: systemPrompt(input.workflowKind), user: input.prompt, maxTokens: MAX_TOKENS },
    cancel,
  );
  const suggestion = cleanSuggestion(content);
  if (!suggestion) throw new HttpError(502, "The language model returned an empty prompt.");
  return suggestion;
}

export interface WorkflowEnhancement {
  prompt: string;
  /** False when the prompt was left as typed; `reason` then says why (for the server log). */
  changed: boolean;
  reason?: string;
}

const DEFAULT_DURATION_SECONDS = 5;

/** The manifest's entries for the LoRAs this job uses. */
function chosenLoras(manifest: WorkflowManifest, values: Record<string, unknown>) {
  const param = manifest.params.find((p) => p.type === "modifiers");
  const chosen = param ? values[param.id] : undefined;
  if (param?.type !== "modifiers" || !Array.isArray(chosen)) return [];
  return (chosen as unknown[]).flatMap((entry) => {
    const id = (entry as { id?: unknown } | null)?.id;
    return param.choices.filter((choice) => choice.value === id);
  });
}

/** Each chosen LoRA's first trigger word, plus its other trigger words the prompt already uses. */
function triggerPhrases(loras: ReturnType<typeof chosenLoras>, prompt: string): string[] {
  const lower = prompt.toLowerCase();
  const phrases = new Set<string>();
  for (const lora of loras) {
    for (const [index, word] of (lora.triggerWords ?? []).entries()) {
      if (index === 0 || lower.includes(word.toLowerCase())) phrases.add(word);
    }
  }
  return [...phrases].filter(Boolean);
}

/** The video's length in seconds: the form's value, else the param's default, else five. */
function durationSeconds(manifest: WorkflowManifest, values: Record<string, unknown>): number {
  const id = manifest.promptGuide?.durationParam;
  const param = manifest.params.find((p) => p.id === id);
  const fromForm = id === undefined ? Number.NaN : Number(values[id]);
  if (fromForm > 0) return fromForm;
  return param?.type === "int" || param?.type === "float"
    ? param.default
    : DEFAULT_DURATION_SECONDS;
}

/**
 * Rewrites a prompt with the workflow's prompt guide. A rewrite that fails a guardrail (lost a
 * name or quoted line, added an explicit word, broke the video format) gives the original prompt
 * back with `changed: false`. Throws only HttpError, when the model call itself fails.
 */
export async function enhanceForWorkflow(
  llm: LlmConfig,
  input: { manifest: WorkflowManifest; prompt: string; values: Record<string, unknown> },
  cancel: AbortSignal,
): Promise<WorkflowEnhancement> {
  const { manifest, prompt, values } = input;
  const guide = manifest.promptGuide;
  const unchanged = (reason: string): WorkflowEnhancement => ({ prompt, changed: false, reason });
  if (!guide) return unchanged("no guide");
  if (shouldSkip(guide.guide, prompt)) return unchanged("already in the video format");

  const video = guide.guide === "video-shots";
  const loras = chosenLoras(manifest, values);
  const phrases = triggerPhrases(loras, prompt);
  const seconds = durationSeconds(manifest, values);
  const settings = GUIDE_SETTINGS[guide.guide];
  const model = (video ? llm.videoEnhanceModel : llm.imageEnhanceModel) ?? llm.model;
  const content = await chatCompletion(
    { ...llm, model, timeoutMs: settings.timeoutMs },
    {
      system: systemPromptFor(guide.guide, {
        medium: guide.medium,
        durationSeconds: seconds,
        phrases,
        voice: manifest.params.some(
          (p) => p.type === "audio" && typeof values[p.id] === "string" && values[p.id] !== "",
        ),
      }),
      user: withAddonNotes(prompt, loras),
      // Room for a long prompt to come back whole.
      maxTokens: Math.max(settings.maxTokens, wordCount(prompt) * 3),
      temperature: settings.temperature,
    },
    cancel,
  );
  let text = cleanSuggestion(content);
  if (!text) return unchanged("empty answer");

  if (video) {
    const checked = validateVideo(text, prompt, seconds);
    if (!checked.ok) return unchanged(checked.reason);
    text = checked.text;
  } else {
    text = capImage(text, Math.max(150, Math.ceil(wordCount(prompt) * 1.5)));
  }
  text = ensurePhrases(text, phrases, guide.guide);
  if (!keepsNames(prompt, text)) return unchanged("lost a name, colour or quoted text");
  if (!manifest.nsfw && addsExplicitTerms(prompt, text)) return unchanged("added explicit words");
  return { prompt: text, changed: true };
}
