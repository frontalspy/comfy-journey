import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import type { LlmConfig } from "../config.js";
import { LIMITS } from "../limits.js";
import { asUser } from "../test/asUser.js";
import { type Answer, completion, type FakeLlm, json, startFakeLlm } from "../test/fakeLlm.js";
import { ALICE, createHarness, type Harness } from "../test/harness.js";

const API_KEY = "sk-test-not-a-real-key";

let harness: Harness | undefined;
let upstream: FakeLlm | undefined;

async function teardown(): Promise<void> {
  await harness?.close();
  await upstream?.close();
  harness = undefined;
  upstream = undefined;
}
afterEach(teardown);

async function setup(answer: Answer, llm: Partial<LlmConfig> = {}) {
  const fake = await startFakeLlm(answer);
  const h = await createHarness({
    start: false,
    llm: { url: fake.url, apiKey: API_KEY, model: "test-model", timeoutMs: 5_000, ...llm },
  });
  upstream = fake;
  harness = h;
  return { alice: asUser(h, ALICE), fake, h };
}

const enhance = (alice: ReturnType<typeof asUser>, body: unknown) =>
  alice.post("/api/prompt/enhance").send(body as object);

describe("POST /api/prompt/enhance", () => {
  it("is off, and reported off, when no language model is configured", async () => {
    harness = await createHarness({ start: false });
    const alice = asUser(harness, ALICE);
    expect((await alice.get("/api/system")).body.promptEnhance).toBe(false);
    const res = await enhance(alice, { prompt: "a fox" });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not set up/);
  });

  it("returns the cleaned suggestion and sends the key only to the model", async () => {
    const answer = '<think>plan</think>\n  "A red fox in a snowy pine forest, golden hour light"  ';
    const { alice, fake, h } = await setup(json(200, completion(answer)));
    expect((await alice.get("/api/system")).body.promptEnhance).toBe(true);

    const res = await enhance(alice, { prompt: "a fox", workflowKind: "t2v" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ prompt: "A red fox in a snowy pine forest, golden hour light" });

    const [call] = fake.calls;
    expect(call?.path).toBe("/v1/chat/completions");
    expect(call?.authorization).toBe(`Bearer ${API_KEY}`);
    expect(call?.body.model).toBe("test-model");
    const messages = call?.body.messages as { role: string; content: string }[];
    expect(messages[0]?.content).toMatch(/video generation model/);
    expect(messages[1]).toEqual({ role: "user", content: "a fox" });
    expect(JSON.stringify(res.body)).not.toContain(API_KEY);
    expect(h.warnings.join("\n")).not.toContain(API_KEY);
  });

  it("sends no Authorization header without a key", async () => {
    const { alice, fake } = await setup(json(200, completion("a fox")), { apiKey: undefined });
    expect((await enhance(alice, { prompt: "a fox" })).status).toBe(200);
    expect(fake.calls[0]?.authorization).toBeUndefined();
  });

  it("maps a 401 from the model to a 502 that names the credentials, without the key", async () => {
    const { alice, h } = await setup(json(401, { error: "invalid api key" }));
    const res = await enhance(alice, { prompt: "a fox" });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/credentials/);
    expect(JSON.stringify(res.body)).not.toContain(API_KEY);
    expect(h.warnings.join("\n")).not.toContain(API_KEY);
  });

  it("answers 504 when the model is too slow", async () => {
    const { alice } = await setup(() => undefined, { timeoutMs: 150 });
    expect((await enhance(alice, { prompt: "a fox" })).status).toBe(504);
  });

  it("answers 502 for a garbage, empty or oversized answer, or an unreachable model", async () => {
    const answers: Answer[] = [
      (res) => res.end("<html>not json</html>"),
      json(200, { choices: [] }),
      json(200, completion('  ""  ')),
      json(200, completion("x".repeat(300 * 1024))),
    ];
    for (const answer of answers) {
      const { alice } = await setup(answer);
      const res = await enhance(alice, { prompt: "a fox" });
      expect(res.status).toBe(502);
      expect(typeof res.body.error).toBe("string");
      await teardown();
    }
    const { alice } = await setup(json(200, completion("unused")), { url: "http://127.0.0.1:9" });
    const res = await enhance(alice, { prompt: "a fox" });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/could not be reached/);
  });

  it("validates the request and needs an identity", async () => {
    const { alice, fake, h } = await setup(json(200, completion("a fox")));
    for (const body of [
      {},
      { prompt: "   " },
      { prompt: "x".repeat(4001) },
      { prompt: "a", x: 1 },
    ]) {
      expect((await enhance(alice, body)).status).toBe(400);
    }
    const anonymous = await request(h.app).post("/api/prompt/enhance").send({ prompt: "a" });
    expect(anonymous.status).toBe(401);
    expect(fake.calls).toHaveLength(0);
  });

  it("rate limits each owner", async () => {
    const { alice } = await setup(json(200, completion("a fox")));
    for (let i = 0; i < LIMITS.promptEnhanceRateLimit.hits; i += 1) {
      expect((await enhance(alice, { prompt: "a fox" })).status).toBe(200);
    }
    expect((await enhance(alice, { prompt: "a fox" })).status).toBe(429);
  });
});

describe("POST /api/prompt/enhance with a workflow", () => {
  const FIXTURE = path.resolve(import.meta.dirname, "../test/fixtures/fixture-txt2img");

  /** Copies the txt2img fixture as a guided workflow and a guided NSFW one, then reloads. */
  async function addGuidedWorkflows(h: Harness): Promise<void> {
    const source = JSON.parse(fs.readFileSync(path.join(FIXTURE, "manifest.json"), "utf8"));
    for (const [id, nsfw] of [
      ["fixture-guided", false],
      ["fixture-guided-nsfw", true],
    ] as const) {
      const dir = path.join(h.services.config.workflowsDir, id);
      fs.cpSync(FIXTURE, dir, { recursive: true });
      const promptGuide = { guide: "krea2" };
      fs.writeFileSync(
        path.join(dir, "manifest.json"),
        JSON.stringify({ ...source, id, nsfw, promptGuide }),
      );
    }
    await h.services.ctx.registry.refresh();
  }

  async function guided(answer: Answer) {
    const made = await setup(answer);
    await addGuidedWorkflows(made.h);
    return made;
  }

  it("rewrites with the workflow's guide and reports the change", async () => {
    const { alice, fake } = await guided(json(200, completion("A photograph of a fox in snow.")));
    const res = await enhance(alice, { prompt: "a fox", workflowId: "fixture-guided" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ prompt: "A photograph of a fox in snow.", changed: true });
    const messages = fake.calls[0]?.body.messages as { content: string }[];
    expect(messages[0]?.content).toMatch(/Krea 2/);
  });

  it("leaves a long prompt alone without asking the model", async () => {
    const { alice, fake } = await guided(json(200, completion("unused")));
    const long = Array.from({ length: 70 }, (_, i) => `word${i}`).join(" ");
    const res = await enhance(alice, { prompt: long, workflowId: "fixture-guided" });
    expect(res.body).toEqual({ prompt: long, changed: false });
    expect(fake.calls).toHaveLength(0);
  });

  it("uses the generic rewrite for a workflow without a guide", async () => {
    const { alice, fake } = await guided(json(200, completion("A fox in a field.")));
    const res = await enhance(alice, { prompt: "a fox", workflowId: "fixture-txt2img" });
    expect(res.body).toEqual({ prompt: "A fox in a field.", changed: true });
    const messages = fake.calls[0]?.body.messages as { content: string }[];
    expect(messages[0]?.content).toMatch(/image generation model/);
  });

  it("answers 404 for an unknown workflow, and for an NSFW one that is hidden", async () => {
    const { alice, fake } = await guided(json(200, completion("A fox.")));
    expect((await enhance(alice, { prompt: "a fox", workflowId: "nope" })).status).toBe(404);
    const hidden = await enhance(alice, { prompt: "a fox", workflowId: "fixture-guided-nsfw" });
    expect(hidden.status).toBe(404);
    expect(fake.calls).toHaveLength(0);

    expect((await alice.put("/api/settings").send({ nsfwVisible: true })).status).toBe(200);
    const shown = await enhance(alice, { prompt: "a fox", workflowId: "fixture-guided-nsfw" });
    expect(shown.status).toBe(200);
  });
});
