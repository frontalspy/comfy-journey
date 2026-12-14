import { type EnhancePromptResponse, enhancePromptRequestSchema } from "@comfy/shared";
import { Router } from "express";
import { HttpError, NotFoundError, parseBody } from "../core/kit/index.js";
import { enhancePrompt } from "../prompt/enhance.js";
import type { AppServices } from "../services.js";
import { ownerOf } from "./helpers.js";

/** POST /prompt/enhance: a richer prompt from the configured language model, when there is one. */
export function promptRoutes(services: AppServices): Router {
  const router = Router();

  router.post("/prompt/enhance", async (req, res) => {
    const ownerId = ownerOf(req);
    const llm = services.config.llm;
    if (!llm) throw new NotFoundError("Prompt help is not set up on this server.");
    if (!services.enhanceLimiter.tryHit(ownerId)) {
      throw new HttpError(429, "Too many rewrites at once. Try again in a minute.");
    }
    const input = parseBody(enhancePromptRequestSchema, req.body);
    // Stop the model when the browser stops waiting.
    const gone = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) gone.abort();
    });
    try {
      const prompt = await enhancePrompt(llm, input, gone.signal);
      res.json({ prompt } satisfies EnhancePromptResponse);
    } catch (err) {
      // Status and our own message only: never the prompt, the answer or the key.
      if (err instanceof HttpError) services.ctx.log.warn(`[enhance] ${err.status} ${err.message}`);
      throw err;
    }
  });
  return router;
}
