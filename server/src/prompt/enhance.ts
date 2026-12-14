import type { EnhancePromptRequest, WorkflowKind } from "@comfy/shared";
import type { LlmConfig } from "../config.js";
import { HttpError } from "../core/kit/index.js";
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

/** Drops a reasoning model's thinking, then surrounding whitespace and quotes, then caps length. */
export function cleanSuggestion(text: string): string {
  let result = withoutThinking(text).trim();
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
