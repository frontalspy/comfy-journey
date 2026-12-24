import {
  type EnhancePromptResponse,
  enhancePromptRequestSchema,
  type RoutePromptResponse,
  routePromptRequestSchema,
  type SuggestModifiersResponse,
  suggestModifiersRequestSchema,
  type WorkflowManifest,
} from "@comfy/shared";
import { type Request, type Response, Router } from "express";
import type { LlmConfig } from "../config.js";
import { HttpError, NotFoundError, parseBody } from "../core/kit/index.js";
import { enhanceForWorkflow, enhancePrompt } from "../prompt/enhance.js";
import { routeCandidates, routeWorkflow } from "../prompt/route.js";
import { choicesForModel, suggestModifiers, withRecommendedStrengths } from "../prompt/suggest.js";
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
  function admit(
    req: Request,
    limiter = services.enhanceLimiter,
  ): { llm: LlmConfig; ownerId: string } {
    const ownerId = ownerOf(req);
    const llm = services.config.llm;
    if (!llm) throw new NotFoundError("Prompt help is not set up on this server.");
    if (!limiter.tryHit(ownerId)) {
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

  /**
   * The workflow, and whether this owner has NSFW content on. The registry already dropped nsfw
   * workflows and choices when the server forbids them.
   */
  async function visibleWorkflow(
    ownerId: string,
    workflowId: string,
  ): Promise<{ workflow: WorkflowManifest; nsfwVisible: boolean }> {
    const workflow = services.ctx.registry.get(workflowId)?.loaded.manifest;
    const { nsfwVisible } = await readSettings(services.db, ownerId);
    if (!workflow || (workflow.nsfw && !nsfwVisible)) throw new NotFoundError("Workflow not found");
    return { workflow, nsfwVisible };
  }

  router.post("/prompt/enhance", async (req, res) => {
    const { llm, ownerId } = admit(req);
    const input = parseBody(enhancePromptRequestSchema, req.body);
    if (!input.workflowId) {
      const prompt = await askModel(res, "enhance", (cancel) => enhancePrompt(llm, input, cancel));
      res.json({ prompt } satisfies EnhancePromptResponse);
      return;
    }
    const { workflow } = await visibleWorkflow(ownerId, input.workflowId);
    if (!workflow.promptGuide) {
      const kind = input.workflowKind ?? workflow.kind;
      const prompt = await askModel(res, "enhance", (cancel) =>
        enhancePrompt(llm, { ...input, workflowKind: kind }, cancel),
      );
      res.json({ prompt, changed: true } satisfies EnhancePromptResponse);
      return;
    }
    const result = await askModel(res, "enhance", (cancel) =>
      enhanceForWorkflow(
        llm,
        { manifest: workflow, prompt: input.prompt, values: input.values ?? {} },
        cancel,
      ),
    );
    if (result.reason)
      services.ctx.log.warn(`[enhance] left the prompt as it was: ${result.reason}`);
    res.json({ prompt: result.prompt, changed: result.changed } satisfies EnhancePromptResponse);
  });

  router.post("/prompt/suggest-modifiers", async (req, res) => {
    const { llm, ownerId } = admit(req);
    const input = parseBody(suggestModifiersRequestSchema, req.body);
    const { workflow, nsfwVisible } = await visibleWorkflow(ownerId, input.workflowId);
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

  router.post("/prompt/route", async (req, res) => {
    const { llm, ownerId } = admit(req, services.routeLimiter);
    const input = parseBody(routePromptRequestSchema, req.body);
    const { nsfwVisible } = await readSettings(services.db, ownerId);
    const { registry } = services.ctx;
    const known = registry.list().flatMap(({ id }) => registry.get(id) ?? []);
    const candidates = routeCandidates(
      known.map(({ loaded, available }) => ({ manifest: loaded.manifest, available })),
      { mode: input.mode, imageCount: input.imageCount, nsfwVisible },
    );
    const routed = await askModel(res, "route", (cancel) =>
      routeWorkflow(llm, input.prompt, candidates, cancel, input.imageCount),
    );
    if (!routed) throw new NotFoundError("No workflow is available for that.");
    if (routed.reason) services.ctx.log.warn(`[route] used the default workflow: ${routed.reason}`);

    // LoRAs beyond the workflow's defaults; skipped when the model already failed once.
    const param = routed.manifest.params.find((p) => p.type === "modifiers");
    let modifiers: { id: string; strength: number }[] = [];
    if (routed.source === "model" && param?.type === "modifiers") {
      const choices = choicesForModel(param.choices, nsfwVisible);
      const already = new Set(param.default.map((chosen) => chosen.id));
      modifiers = await askModel(res, "route", (cancel) =>
        suggestModifiers(
          { ...llm, timeoutMs: Math.min(llm.timeoutMs, 5_000) },
          { prompt: input.prompt, choices, maxCount: param.maxCount },
          cancel,
        ),
      )
        .then((ids) => withRecommendedStrengths(param, ids).filter((m) => !already.has(m.id)))
        .catch(() => []);
    }
    res.json({
      workflowId: routed.manifest.id,
      modifiers,
      source: routed.source,
    } satisfies RoutePromptResponse);
  });
  return router;
}
