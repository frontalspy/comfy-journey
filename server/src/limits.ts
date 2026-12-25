import { MAX_PROMPT_LENGTH } from "@comfy/shared";
/** Global ceilings no workflow manifest can exceed. Enforced in buildValuesSchema. */
export const LIMITS = {
  maxPromptLength: MAX_PROMPT_LENGTH,
  maxBatch: 8,
  maxSteps: 80,
  /** Width times height, per image. */
  maxPixels: 2048 * 2048,
  maxDimension: 4096,
  maxFrames: 121,
  maxImageInputBytes: 20 * 1024 * 1024,
  /** Jobs a single owner may have queued or waiting for the GPU at once. */
  maxWaitingJobsPerOwner: 4,
  /** POST /api/jobs (and the derived routes) per owner per window. */
  jobCreateRateLimit: { hits: 12, windowMs: 60_000 },
  /** POST /api/prompt/enhance per owner per window: each call runs a local language model. */
  promptEnhanceRateLimit: { hits: 10, windowMs: 60_000 },
  /** POST /api/prompt/route per owner per window: separate, so routing while typing never blocks Enhance. */
  promptRouteRateLimit: { hits: 30, windowMs: 60_000 },
} as const;
