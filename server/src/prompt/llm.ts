import { z } from "zod";
import type { LlmConfig } from "../config.js";
import { HttpError } from "../core/kit/index.js";

/** An answer body larger than this is refused without being parsed. */
const MAX_BODY_BYTES = 256 * 1024;

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

export interface ChatRequest {
  system: string;
  user: string;
  maxTokens: number;
  temperature?: number;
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

function upstreamFailure(status: number): HttpError {
  return new HttpError(
    502,
    status === 401 || status === 403
      ? "The language model refused the server's credentials (check LLM_API_KEY)."
      : `The language model failed (HTTP ${status}).`,
  );
}

/** POSTs to the model with a timeout; `cancel` stops it early (the browser left). */
async function post(llm: LlmConfig, chat: ChatRequest, cancel: AbortSignal): Promise<string> {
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
          { role: "system", content: chat.system },
          { role: "user", content: chat.user },
        ],
        max_tokens: chat.maxTokens,
        ...(chat.temperature === undefined ? {} : { temperature: chat.temperature }),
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

/** One OpenAI-compatible chat completion: the first message's text. Throws only HttpError. */
export async function chatCompletion(
  llm: LlmConfig,
  chat: ChatRequest,
  cancel: AbortSignal,
): Promise<string> {
  const text = await post(llm, chat, cancel);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  const parsed = completionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(502, "The language model sent an unexpected answer.");
  return parsed.data.choices[0]?.message.content ?? "";
}

const UNLOAD_TIMEOUT_MS = 5_000;

/**
 * Asks the model server to unload the model so ComfyUI gets the VRAM (Unsloth's POST /unload; any
 * other server answers 404 and nothing happens). Best effort: it never throws, a model that is
 * busy (409), not loaded or an unsupported server is not worth a log line, and the next request
 * simply loads the model again.
 */
export async function unloadModel(
  llm: LlmConfig,
  log: Pick<Console, "warn">,
  model = llm.model,
): Promise<void> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (llm.apiKey) headers.authorization = `Bearer ${llm.apiKey}`;
  try {
    const res = await fetch(`${llm.url}/unload`, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(UNLOAD_TIMEOUT_MS),
      body: JSON.stringify({ model_path: model }),
    });
    await res.body?.cancel();
    if (res.status >= 500) log.warn(`[llm] could not unload the model (HTTP ${res.status})`);
  } catch {
    // The model server is off or slow: nothing to free.
  }
}

/** Unloads every distinct model the server may have loaded (chat, image and video rewriting). */
export async function unloadModels(llm: LlmConfig, log: Pick<Console, "warn">): Promise<void> {
  const models = new Set([llm.model, llm.imageEnhanceModel, llm.videoEnhanceModel]);
  models.delete(undefined);
  await Promise.all([...models].map((model) => unloadModel(llm, log, model)));
}

/** Drops a reasoning model's thinking. */
export function withoutThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, "");
}
