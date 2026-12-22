import {
  ENHANCE_KEY,
  type JobEnhancement,
  jobEnhancementSchema,
  type WorkflowManifest,
} from "@comfy/shared";
import type { JobContext } from "./jobContext.js";
import type { JobRow } from "./jobRepo.js";
import { updateJob } from "./jobState.js";

/** The text param a person types the prompt into: `prompt`, else the first text param. */
export function promptParamId(manifest: WorkflowManifest): string | undefined {
  const texts = manifest.params.filter((param) => param.type === "text");
  return (texts.find((param) => param.id === "prompt") ?? texts[0])?.id;
}

/** The enhancement marker in a job's stored params, when there is a valid one. */
export function readEnhancement(params: Record<string, unknown>): JobEnhancement | undefined {
  const parsed = jobEnhancementSchema.safeParse(params[ENHANCE_KEY]);
  return parsed.success ? parsed.data : undefined;
}

/** The stored params as the workflow's strict values schema knows them: no marker. */
export function withoutEnhancement(params: Record<string, unknown>): Record<string, unknown> {
  const { [ENHANCE_KEY]: _marker, ...values } = params;
  return values;
}

/**
 * Runs the enhancement a job asked for, once. A `pending` marker becomes `done` (with the text the
 * person typed) when the prompt was rewritten, and is removed whenever it was not, so a requeue
 * or crash recovery never enhances twice. A failure never fails the job: it runs as typed. When the
 * job is cancelled (or the server stops) mid-call the row is left alone.
 */
export async function enhanceJobPrompt(
  ctx: JobContext,
  job: JobRow,
  manifest: WorkflowManifest,
  signal: AbortSignal,
): Promise<JobRow> {
  if (readEnhancement(job.params)?.state !== "pending") return job;
  const values = withoutEnhancement(job.params);
  const settle = async (params: Record<string, unknown>): Promise<JobRow> => {
    await updateJob(ctx, job.id, { params });
    return { ...job, params };
  };

  const id = promptParamId(manifest);
  const typed = id ? values[id] : undefined;
  if (!ctx.enhancePrompt || !manifest.promptGuide || !id || typeof typed !== "string") {
    return settle(values);
  }
  try {
    const result = await ctx.enhancePrompt({ manifest, prompt: typed, values }, signal);
    if (signal.aborted) return job;
    if (result.changed) {
      return settle({
        ...values,
        [id]: result.prompt,
        [ENHANCE_KEY]: { state: "done", original: typed },
      });
    }
    ctx.log.warn(
      `[worker] job ${job.id} kept its prompt as typed: ${result.reason ?? "unchanged"}`,
    );
  } catch (err) {
    if (signal.aborted) return job;
    ctx.log.warn(`[worker] job ${job.id} was not enhanced: ${String(err)}`);
  }
  return settle(values);
}
