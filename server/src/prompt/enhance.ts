import type { EnhancePromptRequest, WorkflowKind } from "@comfy/shared";
import { z } from "zod";
import type { LlmConfig } from "../config.js";
import { HttpError } from "../core/kit/index.js";

/** The longest suggestion returned; matches the longest prompt the route accepts. */
const MAX_SUGGESTION_CHARS = 4000;
/** An answer body larger than this is refused without being parsed. */
const MAX_BODY_BYTES = 256 * 1024;
const MAX_TOKENS = 400;

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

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

/** The body as text, or undefined when it is larger than `limit` bytes. */
async function readCapped(res: Response, limit: number): Promise<string | undefined> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const QUOTED = /^["'“‘`]([\s\S]*)["'”’`]$/;

/** Drops a reasoning model's thinking, then surrounding whitespace and quotes, then caps length. */
export function cleanSuggestion(text: string): string {
  let result = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  for (let match = QUOTED.exec(result); match; match = QUOTED.exec(result)) {
    result = (match[1] ?? "").trim();
  }
  return result.slice(0, MAX_SUGGESTION_CHARS).trim();
}

function upstreamFailure(status: number): HttpError {
  return new HttpError(
    502,
    status === 401 || status === 403
      ? "The language model refused the server's credentials (check LLM_API_KEY)."
      : `The language model failed (HTTP ${status}).`,
  );
}

/** POSTs to the model with a timeout; `cancel` stops it early (the browser left). */
async function complete(
  llm: LlmConfig,
  input: EnhancePromptRequest,
  cancel: AbortSignal,
): Promise<string> {
  const timeout = AbortSignal.timeout(llm.timeoutMs);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (llm.apiKey) headers.authorization = `Bearer ${llm.apiKey}`;
  try {
    const res = await fetch(`${llm.url}/chat/completions`, {
      method: "POST",
      headers,
      signal: AbortSignal.any([timeout, cancel]),
      body: JSON.stringify({
        model: llm.model,
        messages: [
          { role: "system", content: systemPrompt(input.workflowKind) },
          { role: "user", content: input.prompt },
        ],
        max_tokens: MAX_TOKENS,
        stream: false,
      }),
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw upstreamFailure(res.status);
    }
    const text = await readCapped(res, MAX_BODY_BYTES);
    if (text === undefined) throw new HttpError(502, "The language model's answer was too large.");
    return text;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (timeout.aborted) throw new HttpError(504, "The language model took too long to answer.");
    throw new HttpError(502, "The language model could not be reached.");
  }
}

/** Asks the configured model for a richer version of `input.prompt`. Throws only HttpError. */
export async function enhancePrompt(
  llm: LlmConfig,
  input: EnhancePromptRequest,
  cancel: AbortSignal,
): Promise<string> {
  const text = await complete(llm, input, cancel);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  const parsed = completionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(502, "The language model sent an unexpected answer.");
  const suggestion = cleanSuggestion(parsed.data.choices[0]?.message.content ?? "");
  if (!suggestion) throw new HttpError(502, "The language model returned an empty prompt.");
  return suggestion;
}
