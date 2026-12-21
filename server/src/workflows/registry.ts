import path from "node:path";
import type { ManifestParam, PublicWorkflow } from "@comfy/shared";
import type { ComfyClient } from "../comfy/client.js";
import { checkWorkflowHealth } from "./health.js";
import { type LoadedWorkflow, loadWorkflows } from "./loader.js";
import { allTargets } from "./paramTargets.js";
import { toPublicWorkflow } from "./toPublic.js";

interface Entry {
  loaded: LoadedWorkflow;
  available: boolean;
  unavailableReason: string | null;
}

export interface RegisteredWorkflow extends Entry {}

/** Drops nsfw modifier choices (and defaults that name them) from a workflow's manifest. */
function withoutNsfwChoices(loaded: LoadedWorkflow): LoadedWorkflow {
  const params = loaded.manifest.params.flatMap((param): ManifestParam[] => {
    if (param.type !== "modifiers") return [param];
    const choices = param.choices.filter((choice) => !choice.nsfw);
    if (choices.length === 0) return [];
    const kept = new Set(choices.map((choice) => choice.value));
    return [{ ...param, choices, default: param.default.filter((d) => kept.has(d.id)) }];
  });
  return { ...loaded, manifest: { ...loaded.manifest, params } };
}

/**
 * The workflows on disk plus their health against ComfyUI's /object_info. If ComfyUI cannot be
 * asked (it is offline) health is unknown and the workflow stays available: jobs simply wait.
 * Workflows flagged nsfw are invisible everywhere when ALLOW_NSFW_WORKFLOWS is false.
 */
export class WorkflowRegistry {
  private entries = new Map<string, Entry>();

  constructor(
    private readonly dir: string,
    private readonly comfy: Pick<ComfyClient, "objectInfo">,
    private readonly allowNsfw: boolean,
    private readonly log: Pick<Console, "warn"> = console,
  ) {}

  async refresh(): Promise<void> {
    const { workflows, problems } = await loadWorkflows(this.dir);
    for (const problem of problems) {
      this.log.warn(`[workflows] ${problem.id} skipped: ${problem.message}`);
    }
    const objectInfo = await this.comfy.objectInfo().catch(() => undefined);
    const next = new Map<string, Entry>();
    for (const found of workflows) {
      // An nsfw add-on belongs only to an nsfw workflow, and only where nsfw is allowed at all.
      const keepNsfwChoices = this.allowNsfw && found.manifest.nsfw;
      const loaded = keepNsfwChoices ? found : withoutNsfwChoices(found);
      const health = objectInfo
        ? checkWorkflowHealth(
            loaded.template,
            objectInfo,
            allTargets(loaded.manifest.params),
            loaded.manifest.params,
          )
        : { ok: true, problems: [] };
      next.set(loaded.manifest.id, {
        loaded,
        available: health.ok,
        unavailableReason: health.ok ? null : health.problems.slice(0, 3).join("; "),
      });
    }
    this.entries = next;
    this.warnAboutDraftPairs();
  }

  /** A draft must stand in for a real workflow of the same kind with the same LoRA ids. */
  private warnAboutDraftPairs(): void {
    const loraIds = (id: string): string =>
      (this.entries.get(id)?.loaded.manifest.params ?? [])
        .flatMap((param) => (param.type === "modifiers" ? param.choices.map((c) => c.value) : []))
        .sort()
        .join(",");
    for (const { loaded } of this.entries.values()) {
      const { id, kind, draftOf } = loaded.manifest;
      if (!draftOf) continue;
      const full = this.entries.get(draftOf)?.loaded.manifest;
      if (!full)
        this.log.warn(`[workflows] ${id} is a draft of "${draftOf}", which is not installed`);
      else if (full.kind !== kind)
        this.log.warn(`[workflows] ${id} and ${draftOf} have different kinds`);
      else if (loraIds(id) !== loraIds(draftOf)) {
        this.log.warn(`[workflows] ${id} and ${draftOf} offer different LoRAs`);
      }
    }
  }

  /** What the picker shows: public DTOs only, never node targets. */
  list(): PublicWorkflow[] {
    return [...this.entries.values()]
      .filter((entry) => this.visible(entry))
      .map((entry) => toPublicWorkflow(entry.loaded.manifest, entry));
  }

  get(id: string): RegisteredWorkflow | undefined {
    const entry = this.entries.get(id);
    return entry && this.visible(entry) ? entry : undefined;
  }

  /** Absolute path of a workflow's preview image, or undefined when it has none. */
  previewPath(id: string): string | undefined {
    const preview = this.get(id)?.loaded.manifest.preview;
    if (!preview) return undefined;
    const name = path.basename(preview);
    if (!/.(png|jpe?g|webp|gif)$/i.test(name)) return undefined;
    return path.join(this.dir, id, name);
  }

  private visible(entry: Entry): boolean {
    return this.allowNsfw || !entry.loaded.manifest.nsfw;
  }
}
