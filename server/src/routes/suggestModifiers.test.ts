import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { LIMITS } from "../limits.js";
import { asUser, type UserClient } from "../test/asUser.js";
import { type Answer, completion, type FakeLlm, json, startFakeLlm } from "../test/fakeLlm.js";
import { ALICE, createHarness, type Harness } from "../test/harness.js";

const FIXTURE = path.resolve(import.meta.dirname, "../test/fixtures/fixture-modifiers");

const CHOICES = [
  {
    value: "alpha",
    label: "Alpha Style",
    description: "A soft look",
    triggerWords: ["vivid"],
    file: "alpha-lora.safetensors",
  },
  { value: "beta", label: "Beta", file: "beta-lora.safetensors" },
  { value: "gamma", label: "Gamma", nsfw: true, file: "gamma-lora.safetensors" },
];

/** Writes the modifiers fixture with richer choices (and an nsfw copy), then reloads the registry. */
async function addModifierWorkflows(h: Harness): Promise<void> {
  const root = h.services.config.workflowsDir;
  const source = JSON.parse(fs.readFileSync(path.join(FIXTURE, "manifest.json"), "utf8"));
  const params = source.params.map((param: { type: string }) =>
    param.type === "modifiers" ? { ...param, maxCount: 2, choices: CHOICES } : param,
  );
  for (const [id, nsfw] of [
    ["fixture-mods", false],
    ["fixture-mods-nsfw", true],
  ] as const) {
    const dir = path.join(root, id);
    fs.cpSync(FIXTURE, dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "manifest.json"),
      JSON.stringify({ ...source, id, nsfw, params }),
    );
  }
  await h.services.ctx.registry.refresh();
}

let harness: Harness | undefined;
let upstream: FakeLlm | undefined;

async function teardown(): Promise<void> {
  await harness?.close();
  await upstream?.close();
  harness = undefined;
  upstream = undefined;
}
afterEach(teardown);

async function setup(answer: Answer, options: { allowNsfw?: boolean; nsfwVisible?: boolean } = {}) {
  const fake = await startFakeLlm(answer);
  const h = await createHarness({
    start: false,
    allowNsfw: options.allowNsfw,
    llm: { url: fake.url, apiKey: undefined, model: "test-model", timeoutMs: 5_000 },
  });
  upstream = fake;
  harness = h;
  await addModifierWorkflows(h);
  const alice = asUser(h, ALICE);
  if (options.nsfwVisible) {
    expect((await alice.put("/api/settings").send({ nsfwVisible: true })).status).toBe(200);
  }
  return { alice, fake, h };
}

const suggest = (alice: UserClient, body: unknown) =>
  alice.post("/api/prompt/suggest-modifiers").send(body as object);

const ask = (alice: UserClient, workflowId = "fixture-mods") =>
  suggest(alice, { prompt: "a vivid fox", workflowId });

/** The choices the fake model was shown, as text. */
const sentChoices = (fake: FakeLlm): string => {
  const messages = fake.calls[0]?.body.messages as { role: string; content: string }[];
  return messages[0]?.content ?? "";
};

describe("POST /api/prompt/suggest-modifiers", () => {
  it("is off when no language model is configured", async () => {
    harness = await createHarness({ start: false });
    await addModifierWorkflows(harness);
    const res = await ask(asUser(harness, ALICE));
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not set up/);
  });

  it("returns the allowed ids and shows the model no file names and no hidden choices", async () => {
    const { alice, fake } = await setup(json(200, completion('["alpha", "beta"]')));
    const res = await ask(alice);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ids: ["alpha", "beta"] });

    const messages = fake.calls[0]?.body.messages as { role: string; content: string }[];
    expect(messages[1]).toEqual({ role: "user", content: "a vivid fox" });
    const shown = sentChoices(fake);
    expect(shown).toContain('"label":"Alpha Style"');
    expect(shown).toContain('"description":"A soft look"');
    expect(shown).toContain('"triggerWords":["vivid"]');
    expect(shown).toContain("at most 2");
    expect(shown).not.toContain("safetensors");
    expect(shown).not.toContain("gamma");
  });

  it("reads fenced JSON and ignores thinking", async () => {
    for (const [answer, ids] of [
      ['```json\n["beta"]\n```', ["beta"]],
      ['<think>maybe ["beta"]?</think>\n["alpha"]', ["alpha"]],
      ["None of them fit. []", []],
    ] as const) {
      const { alice } = await setup(json(200, completion(answer)));
      const res = await ask(alice);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ids });
      await teardown();
    }
  });

  it("drops values that are not allowed, repeats and anything past maxCount", async () => {
    const answer = '["nope", "ALPHA", "alpha", 5, "gamma", "beta"]';
    const { alice } = await setup(json(200, completion(answer)));
    expect((await ask(alice)).body).toEqual({ ids: ["alpha", "beta"] });
  });

  it("answers 502 for an answer with no JSON array, or a broken reply", async () => {
    for (const answer of [
      json(200, completion("I would pick Alpha Style.")),
      json(200, completion('["alpha"')),
      (res) => res.end("<html>not json</html>"),
    ] satisfies Answer[]) {
      const { alice, h } = await setup(answer);
      const res = await ask(alice);
      expect(res.status).toBe(502);
      expect(h.warnings.join("\n")).toMatch(/\[suggest\] 502/);
      expect(h.warnings.join("\n")).not.toContain("fox");
      await teardown();
    }
  });

  it("sends nsfw choices only in an nsfw workflow, and only when this owner has NSFW content on", async () => {
    const { alice, fake } = await setup(json(200, completion('["gamma"]')), { nsfwVisible: true });
    expect((await ask(alice, "fixture-mods-nsfw")).body).toEqual({ ids: ["gamma"] });
    expect(sentChoices(fake)).toContain('"value":"gamma"');
  });

  it("never sends an nsfw choice for a workflow that is not nsfw", async () => {
    const { alice, fake } = await setup(json(200, completion('["gamma"]')), { nsfwVisible: true });
    expect((await ask(alice)).body).toEqual({ ids: [] });
    expect(sentChoices(fake)).not.toContain("gamma");
  });

  it("never sends nsfw choices when the server forbids them", async () => {
    const { alice, fake } = await setup(json(200, completion('["gamma"]')), {
      allowNsfw: false,
      nsfwVisible: true,
    });
    expect((await ask(alice)).body).toEqual({ ids: [] });
    expect(sentChoices(fake)).not.toContain("gamma");
    expect((await ask(alice, "fixture-mods-nsfw")).status).toBe(404);
  });

  it("answers 404 for an unknown, hidden or LoRA-less workflow without asking the model", async () => {
    const { alice, fake } = await setup(json(200, completion("[]")));
    for (const workflowId of ["nope", "fixture-mods-nsfw", "fixture-txt2img"]) {
      expect((await ask(alice, workflowId)).status).toBe(404);
    }
    expect(fake.calls).toHaveLength(0);
  });

  it("validates the request and needs an identity", async () => {
    const { alice, fake, h } = await setup(json(200, completion("[]")));
    for (const body of [
      {},
      { prompt: "a fox" },
      { prompt: "   ", workflowId: "fixture-mods" },
      { prompt: "x".repeat(6001), workflowId: "fixture-mods" },
      { prompt: "a fox", workflowId: "../etc" },
      { prompt: "a fox", workflowId: "fixture-mods", nsfwVisible: true },
    ]) {
      expect((await suggest(alice, body)).status).toBe(400);
    }
    const anonymous = await request(h.app)
      .post("/api/prompt/suggest-modifiers")
      .send({ prompt: "a", workflowId: "fixture-mods" });
    expect(anonymous.status).toBe(401);
    expect(fake.calls).toHaveLength(0);
  });

  it("shares the per-owner rate limit with Enhance", async () => {
    const { alice } = await setup(json(200, completion("[]")));
    for (let i = 0; i < LIMITS.promptEnhanceRateLimit.hits; i += 1) {
      expect((await ask(alice)).status).toBe(200);
    }
    expect((await ask(alice)).status).toBe(429);
    expect((await alice.post("/api/prompt/enhance").send({ prompt: "a fox" })).status).toBe(429);
  });
});
