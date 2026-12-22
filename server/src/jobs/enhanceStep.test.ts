import fs from "node:fs";
import path from "node:path";
import { ENHANCE_KEY } from "@comfy/shared";
import { afterEach, describe, expect, it } from "vitest";
import type { LlmConfig } from "../config.js";
import { asUser, type UserClient } from "../test/asUser.js";
import { type Answer, completion, type FakeLlm, json, startFakeLlm } from "../test/fakeLlm.js";
import { ALICE, createHarness, type Harness, until } from "../test/harness.js";
import { submitJob, waitForStatus } from "../test/jobHelpers.js";
import { uploadPng } from "../test/uploadHelpers.js";
import { getJobById, insertJob } from "./jobRepo.js";

const ENHANCED = "A photograph of a fox in snow.";

let harness: Harness | undefined;
let llm: FakeLlm | undefined;
afterEach(async () => {
  await harness?.close();
  await llm?.close();
  harness = undefined;
  llm = undefined;
});

interface Setup {
  h: Harness;
  alice: UserClient;
  fake: FakeLlm;
}

/** A harness with the guided fixture workflows and a fake language model (or none). */
async function setup(
  answer: Answer = json(200, completion(ENHANCED)),
  options: { start?: boolean; withLlm?: boolean } = {},
): Promise<Setup> {
  const fake = await startFakeLlm(answer);
  llm = fake;
  const config: LlmConfig = { url: fake.url, model: "base-model", timeoutMs: 5_000 };
  const h = await createHarness({
    start: options.start,
    llm: options.withLlm === false ? undefined : config,
  });
  harness = h;
  for (const [id, source] of [
    ["fixture-guided", "fixture-txt2img"],
    ["fixture-guided-img", "fixture-img2img"],
  ] as const) {
    const dir = path.join(h.services.config.workflowsDir, id);
    fs.cpSync(path.join(h.services.config.workflowsDir, source), dir, { recursive: true });
    const manifestPath = path.join(dir, "manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({ ...manifest, id, promptGuide: { guide: "krea2" } }),
    );
  }
  await h.services.ctx.registry.refresh();
  return { h, alice: asUser(h, ALICE), fake };
}

/** The rewrite requests the model received (unload requests are not counted). */
const chatCalls = (fake: FakeLlm): FakeLlm["calls"] =>
  fake.calls.filter((call) => call.path.endsWith("/chat/completions"));

const GUIDED = { workflowId: "fixture-guided", values: { prompt: "a fox" }, enhance: true };

type Submitted = { prompt: Record<string, { inputs: { text?: string } }> };
const submittedPrompts = (h: Harness): unknown[] =>
  h.comfy.submitted.map((entry) => (entry as Submitted).prompt["6"]?.inputs.text);

async function storedParams(h: Harness, jobId: string): Promise<Record<string, unknown>> {
  return (await getJobById(h.services.db, jobId))?.params ?? {};
}

async function imageParams(alice: UserClient, jobId: string): Promise<Record<string, unknown>> {
  const done = await waitForStatus(alice, jobId, "done");
  const [imageId] = done.imageIds as string[];
  return (await alice.get(`/api/images/${imageId}`)).body.params;
}

describe("the enhance marker at job creation", () => {
  it("is written as pending for a guided workflow with a prompt", async () => {
    const { h, alice } = await setup(undefined, { start: false });
    const job = await submitJob(alice, GUIDED);
    expect(await storedParams(h, job.id)).toMatchObject({
      prompt: "a fox",
      [ENHANCE_KEY]: { state: "pending" },
    });
  });

  it("is not written without the flag", async () => {
    const { h, alice } = await setup(undefined, { start: false });
    const job = await submitJob(alice, { ...GUIDED, enhance: undefined });
    expect(await storedParams(h, job.id)).not.toHaveProperty(ENHANCE_KEY);
  });

  it("is ignored for a workflow without a guide", async () => {
    const { h, alice } = await setup(undefined, { start: false });
    const job = await submitJob(alice, {
      workflowId: "fixture-txt2img",
      values: { prompt: "a fox" },
      enhance: true,
    });
    expect(await storedParams(h, job.id)).not.toHaveProperty(ENHANCE_KEY);
  });

  it("is ignored when the server has no language model", async () => {
    const { h, alice } = await setup(undefined, { start: false, withLlm: false });
    const job = await submitJob(alice, GUIDED);
    expect(await storedParams(h, job.id)).not.toHaveProperty(ENHANCE_KEY);
  });

  it("is ignored when the prompt is empty", async () => {
    const { h, alice } = await setup(undefined, { start: false });
    const job = await submitJob(alice, { ...GUIDED, values: { prompt: "  " } });
    expect(await storedParams(h, job.id)).not.toHaveProperty(ENHANCE_KEY);
  });

  it("is ignored when a reference picture is chosen, and the model is never asked", async () => {
    const { h, alice, fake } = await setup();
    const picture = await uploadPng(alice);
    const job = await submitJob(alice, {
      workflowId: "fixture-guided-img",
      values: { prompt: "a fox", image: picture.id },
      enhance: true,
    });
    await waitForStatus(alice, job.id, "done");
    expect(await storedParams(h, job.id)).not.toHaveProperty(ENHANCE_KEY);
    expect(chatCalls(fake)).toHaveLength(0);
  });
});

describe("the enhancement step", () => {
  it("sends the enhanced prompt to ComfyUI and keeps the original in the result's params", async () => {
    const { h, alice, fake } = await setup();
    const job = await submitJob(alice, GUIDED);
    const params = await imageParams(alice, job.id);

    expect(chatCalls(fake)).toHaveLength(1);
    expect(submittedPrompts(h)).toEqual([ENHANCED]);
    expect(params).toMatchObject({
      prompt: ENHANCED,
      [ENHANCE_KEY]: { state: "done", original: "a fox" },
    });
    expect((await storedParams(h, job.id))[ENHANCE_KEY]).toEqual({
      state: "done",
      original: "a fox",
    });
    const images = await alice.get("/api/images");
    expect(images.body.items[0].promptSummary).toBe(ENHANCED);
  });

  it("still completes with the original prompt and no marker when the model fails", async () => {
    const { h, alice, fake } = await setup(json(500, {}));
    const job = await submitJob(alice, GUIDED);
    const params = await imageParams(alice, job.id);

    expect(chatCalls(fake)).toHaveLength(1);
    expect(submittedPrompts(h)).toEqual(["a fox"]);
    expect(params.prompt).toBe("a fox");
    expect(params).not.toHaveProperty(ENHANCE_KEY);
    expect(h.warnings.join("\n")).toMatch(/was not enhanced/);
  });

  it("drops the marker when the rewrite is rejected as unchanged", async () => {
    const { h, alice } = await setup(json(200, completion("a naked fox")));
    const job = await submitJob(alice, GUIDED);
    const params = await imageParams(alice, job.id);

    expect(submittedPrompts(h)).toEqual(["a fox"]);
    expect(params).not.toHaveProperty(ENHANCE_KEY);
  });

  it("ends as cancelled when the job is cancelled during the enhancement", async () => {
    const { h, alice, fake } = await setup(() => undefined); // never answers
    const job = await submitJob(alice, GUIDED);
    await until(() => chatCalls(fake).length > 0);
    await alice.post(`/api/jobs/${job.id}/cancel`);

    await waitForStatus(alice, job.id, "cancelled");
    expect(h.comfy.submitted).toHaveLength(0);
    expect(await h.gate.status()).toEqual([]);
  });

  it("does not enhance again when a job whose marker is done is processed", async () => {
    const { h, alice, fake } = await setup(undefined, { start: false });
    await insertJob(h.services.db, {
      id: "job-done",
      ownerId: ALICE,
      workflowId: "fixture-guided",
      workflowHash: "hash",
      params: { prompt: ENHANCED, [ENHANCE_KEY]: { state: "done", original: "a fox" } },
      status: "queued",
      createdAt: new Date().toISOString(),
    });
    h.services.worker.start();

    const params = await imageParams(alice, "job-done");
    expect(chatCalls(fake)).toHaveLength(0);
    expect(submittedPrompts(h)).toEqual([ENHANCED]);
    expect(params[ENHANCE_KEY]).toEqual({ state: "done", original: "a fox" });
  });

  it("settles a pending marker the server can no longer honour", async () => {
    const { h, alice } = await setup(undefined, { start: false, withLlm: false });
    await insertJob(h.services.db, {
      id: "job-pending",
      ownerId: ALICE,
      workflowId: "fixture-guided",
      workflowHash: "hash",
      params: { prompt: "a fox", [ENHANCE_KEY]: { state: "pending" } },
      status: "queued",
      createdAt: new Date().toISOString(),
    });
    h.services.worker.start();

    const params = await imageParams(alice, "job-pending");
    expect(submittedPrompts(h)).toEqual(["a fox"]);
    expect(params).not.toHaveProperty(ENHANCE_KEY);
  });

  it("unloads the models after the enhancement and before the submit", async () => {
    const { h, alice, fake } = await setup();
    const events: string[] = [];
    h.services.ctx.releaseHelperModel = async () => {
      events.push(
        `unload after ${chatCalls(fake).length} model calls, ${h.comfy.submitted.length} submitted`,
      );
    };
    const job = await submitJob(alice, GUIDED);
    await waitForStatus(alice, job.id, "done");
    expect(events).toEqual(["unload after 1 model calls, 0 submitted"]);
  });

  it("still unloads the models when nothing was enhanced", async () => {
    const { h, alice } = await setup();
    const events: string[] = [];
    h.services.ctx.releaseHelperModel = async () => {
      events.push(`unload after ${h.comfy.submitted.length} submitted`);
    };
    const job = await submitJob(alice, { ...GUIDED, enhance: undefined });
    await waitForStatus(alice, job.id, "done");
    expect(events).toEqual(["unload after 0 submitted"]);
  });
});
