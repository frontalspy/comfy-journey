import type { WorkflowManifest } from "@comfy/shared";
import type { LlmConfig } from "../config.js";
import { HttpError } from "../core/kit/index.js";
import { EXPLICIT_TERMS } from "./explicitTerms.js";
import { chatCompletion, withoutThinking } from "./llm.js";

/**
 * Routing never makes someone wait longer than this, whatever the model's own timeout is. It has to
 * cover the server loading the model after another one was in memory, which takes several seconds.
 */
const ROUTE_BUDGET_MS = 15_000;
const MAX_TOKENS = 60;

export interface RoutableWorkflow {
  manifest: WorkflowManifest;
  available: boolean;
}

export interface RouteQuery {
  mode: "image" | "video";
  imageCount: number;
  nsfwVisible: boolean;
}

// shortcut: the same rule as the web's modeOfKind, kept here so the server needs no web code; share it if a third kind appears.
const isVideo = (manifest: WorkflowManifest): boolean =>
  manifest.kind === "i2v" || manifest.kind === "t2v";

const hasText = (manifest: WorkflowManifest): boolean =>
  manifest.params.some((param) => param.type === "text");

/** How many reference pictures a workflow takes: at least, at most. */
function pictureBounds(manifest: WorkflowManifest): { min: number; max: number } {
  let min = 0;
  let max = 0;
  for (const param of manifest.params) {
    if (param.type === "image") {
      min += param.required ? 1 : 0;
      max += 1;
    } else if (param.type === "images") {
      min += param.minCount;
      max += param.maxCount;
    }
  }
  return { min, max };
}

/**
 * The workflows the router may choose between for this request: ready to run, a full-quality one,
 * with a routing line and a prompt (or an upscaler), of the right mode, taking this many pictures,
 * and not NSFW unless the person switched NSFW on.
 */
export function routeCandidates(
  workflows: readonly RoutableWorkflow[],
  query: RouteQuery,
): WorkflowManifest[] {
  return workflows
    .filter(({ available }) => available)
    .map(({ manifest }) => manifest)
    .filter((manifest) => {
      const { min, max } = pictureBounds(manifest);
      return (
        !manifest.draftOf &&
        // A voice line is asked for by name, never guessed from a prompt.
        manifest.kind !== "t2a" &&
        Boolean(manifest.useWhen) &&
        // An upscaler has no prompt box, but "upscale this" with a picture still asks for it.
        (hasText(manifest) || manifest.kind === "upscale") &&
        isVideo(manifest) === (query.mode === "video") &&
        query.imageCount >= min &&
        query.imageCount <= max &&
        (query.nsfwVisible || !manifest.nsfw)
      );
    })
    .sort((a, b) => Number(hasText(b)) - Number(hasText(a))); // never the stand-in over a prompt one
}

/** What the model may see of a workflow: its id and when to use it, nothing else. */
export function workflowsForModel(
  candidates: readonly WorkflowManifest[],
): { id: string; useWhen: string }[] {
  return candidates.map(({ id, useWhen }) => ({ id, useWhen: useWhen ?? "" }));
}

function systemPrompt(
  candidates: readonly WorkflowManifest[],
  fallbackId: string,
  imageCount: number,
): string {
  return [
    "You choose which generator to use for the user's prompt.",
    ...(imageCount ? [`The user attached this many pictures: ${imageCount}.`] : []),
    "Pick exactly one id from this list:",
    ...workflowsForModel(candidates).map(({ id, useWhen }) => `${id}: ${useWhen}`),
    "",
    "Rules:",
    "- Choose by the look the user wants, not by subject alone.",
    `- If unsure, answer "${fallbackId}".`,
    '- Answer with JSON only: {"workflow":"<id>"}',
  ].join("\n");
}

/** The id in the model's answer if it is an allowed one: thinking and fences ignored. */
export function parseWorkflowId(text: string, allowed: ReadonlySet<string>): string | undefined {
  const clean = withoutThinking(text).trim();
  const object = /\{[\s\S]*?\}/.exec(clean);
  let candidate: unknown;
  if (object) {
    try {
      candidate = (JSON.parse(object[0]) as { workflow?: unknown }).workflow;
    } catch {
      candidate = undefined;
    }
  } else {
    candidate = clean.replace(/^["'`\s]+|["'`\s]+$/g, "");
  }
  return typeof candidate === "string" && allowed.has(candidate.trim().toLowerCase())
    ? candidate.trim().toLowerCase()
    : undefined;
}

const EXPLICIT = new RegExp(`\\b(?:${EXPLICIT_TERMS.join("|")})\\b`, "i");

/** Whether the prompt contains a word that justifies an NSFW workflow. */
export const hasExplicitTerm = (prompt: string): boolean => EXPLICIT.test(prompt);

export interface RoutedWorkflow {
  manifest: WorkflowManifest;
  source: "model" | "fallback";
  /** Why the default was used, for the server log; never the prompt or the answer. */
  reason?: string;
}

/**
 * Chooses a workflow for the prompt among the candidates. Any trouble with the model (slow,
 * offline, unusable answer) gives the mode's default workflow instead, never an error. A model
 * pick of an NSFW workflow stands only if the prompt has an explicit term; otherwise the model is
 * asked again without the NSFW workflows.
 */
export async function routeWorkflow(
  llm: LlmConfig,
  prompt: string,
  candidates: readonly WorkflowManifest[],
  cancel: AbortSignal,
  imageCount = 0,
): Promise<RoutedWorkflow | undefined> {
  const first = candidates[0];
  if (!first) return undefined;
  const safe = candidates.filter((manifest) => !manifest.nsfw);
  const fallback = safe.find((m) => m.routeDefault) ?? safe[0] ?? first;
  const budgeted = { ...llm, timeoutMs: Math.min(llm.timeoutMs, ROUTE_BUDGET_MS) };

  async function pick(among: readonly WorkflowManifest[]): Promise<WorkflowManifest | undefined> {
    const standIn = among.find((m) => m.routeDefault) ?? among[0];
    if (!standIn) return undefined;
    const text = await chatCompletion(
      budgeted,
      { system: systemPrompt(among, standIn.id, imageCount), user: prompt, maxTokens: MAX_TOKENS },
      cancel,
    );
    const id = parseWorkflowId(text, new Set(among.map((m) => m.id)));
    return among.find((m) => m.id === id);
  }

  try {
    let chosen = await pick(candidates);
    if (chosen?.nsfw && !hasExplicitTerm(prompt)) chosen = await pick(safe);
    // The model reads "realistic portrait" over "sexy"; an explicit word moves a pick to its NSFW twin.
    const twin = chosen?.nsfwVariant;
    if (chosen && !chosen.nsfw && twin && hasExplicitTerm(prompt)) {
      chosen = candidates.find((m) => m.id === twin) ?? chosen;
    }
    return chosen
      ? { manifest: chosen, source: "model" }
      : { manifest: fallback, source: "fallback", reason: "the answer named no usable workflow" };
  } catch (err) {
    if (err instanceof HttpError) {
      return { manifest: fallback, source: "fallback", reason: err.message };
    }
    throw err;
  }
}
