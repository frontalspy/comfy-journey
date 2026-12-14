import {
  type EnhancePromptResponse,
  enhancePromptRequestSchema,
  type SuggestModifiersResponse,
  suggestModifiersRequestSchema,
} from "@comfy/shared";
import { type Request, type Response, Router } from "express";
import type { LlmConfig } from "../config.js";
import { HttpError, NotFoundError, parseBody } from "../core/kit/index.js";
import { enhancePrompt } from "../prompt/enhance.js";
import { choicesForModel, suggestModifiers } from "../prompt/suggest.js";
import type { AppServices } from "../services.js";
import { ownerOf } from "./helpers.js";
import { readSettings } from "./settings.js";

/**
 * POST /prompt/enhance: a richer prompt; POST /prompt/suggest-modifiers: LoRAs that fit a prompt.
 * Both need the configured language model and share one per-owner rate limit.
 */
export function promptRoutes(services: AppServices): Router {
  const router = Router();

  /** The model and the caller, once the feature is on and the caller is within the limit. */
  function admit(req: Request): { llm: LlmConfig; ownerId: string } {
    const ownerId = ownerOf(req);
    const llm = services.config.llm;
    if (!llm) throw new NotFoundError("Prompt help is not set up on this server.");
    if (!services.enhanceLimiter.tryHit(ownerId)) {
      throw new HttpError(429, "Too many prompt requests at once. Try again in a minute.");
    }
    return { llm, ownerId };
  }

  /** Runs `ask`, stopping the model when the browser stops waiting. Logs status and message only. */
  async function askModel<T>(
    res: Response,
    tag: string,
    ask: (cancel: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const gone = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) gone.abort();
    });
    try {
      return await ask(gone.signal);
    } catch (err) {
      // Never the prompt, the answer or the key.
      if (err instanceof HttpError) services.ctx.log.warn(`[${tag}] ${err.status} ${err.message}`);
      throw err;
    }
  }

  router.post("/prompt/enhance", async (req, res) => {
    const { llm } = admit(req);
    const input = parseBody(enhancePromptRequestSchema, req.body);
    const prompt = await askModel(res, "enhance", (cancel) => enhancePrompt(llm, input, cancel));
    res.json({ prompt } satisfies EnhancePromptResponse);
  });

  router.post("/prompt/suggest-modifiers", async (req, res) => {
    const { llm, ownerId } = admit(req);
    const input = parseBody(suggestModifiersRequestSchema, req.body);
    // The registry already dropped nsfw workflows and choices when the server forbids them.
    const workflow = services.ctx.registry.get(input.workflowId)?.loaded.manifest;
    const { nsfwVisible } = await readSettings(services.db, ownerId);
    if (!workflow || (workflow.nsfw && !nsfwVisible)) throw new NotFoundError("Workflow not found");
    const param = workflow.params.find((p) => p.type === "modifiers");
    if (param?.type !== "modifiers") throw new NotFoundError("This workflow has no LoRAs.");

    const choices = choicesForModel(param.choices, nsfwVisible);
    const ids =
      choices.length === 0
        ? []
        : await askModel(res, "suggest", (cancel) =>
            suggestModifiers(
              llm,
              { prompt: input.prompt, choices, maxCount: param.maxCount },
              cancel,
            ),
          );
    res.json({ ids } satisfies SuggestModifiersResponse);
  });
  return router;
}
