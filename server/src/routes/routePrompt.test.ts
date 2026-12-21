import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LIMITS } from "../limits.js";
import { asUser, type UserClient } from "../test/asUser.js";
import { type Answer, completion, type FakeLlm, json, startFakeLlm } from "../test/fakeLlm.js";
import { ALICE, createHarness, type Harness } from "../test/harness.js";

const FIXTURE = path.resolve(import.meta.dirname, "../test/fixtures/fixture-txt2img");

/** Three prompt workflows of one mode: a default, an alternative and an NSFW one. */
async function addRoutableWorkflows(h: Harness): Promise<void> {
  const root = h.services.config.workflowsDir;
  const source = JSON.parse(fs.readFileSync(path.join(FIXTURE, "manifest.json"), "utf8"));
  const variants = [
    {
      id: "route-default",
      useWhen: "all-round images",
      routeDefault: true,
      nsfwVariant: "route-spicy",
    },
    { id: "route-alt", useWhen: "ink drawings and sketches" },
    { id: "route-spicy", useWhen: "explicit photographs", nsfw: true },
  ];
  for (const variant of variants) {
    const dir = path.join(root, variant.id);
    fs.cpSync(FIXTURE, dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "manifest.json"),
      JSON.stringify({ ...source, name: variant.id, ...variant }),
    );
  }
  await h.services.ctx.registry.refresh();
}

let harness: Harness | undefined;
let upstream: FakeLlm | undefined;

afterEach(async () => {
  await harness?.close();
  await upstream?.close();
  harness = undefined;
  upstream = undefined;
});

async function setup(answer: Answer, options: { nsfwVisible?: boolean } = {}) {
  const fake = await startFakeLlm(answer);
  const h = await createHarness({
    start: false,
    llm: { url: fake.url, apiKey: undefined, model: "test-model", timeoutMs: 5_000 },
  });
  upstream = fake;
  harness = h;
  await addRoutableWorkflows(h);
  const alice = asUser(h, ALICE);
  if (options.nsfwVisible) await alice.put("/api/settings").send({ nsfwVisible: true });
  return { alice, fake, h };
}

const route = (alice: UserClient, prompt: string, body: object = {}) =>
  alice.post("/api/prompt/route").send({ prompt, mode: "image", ...body });

const pick = (id: string) => json(200, completion(JSON.stringify({ workflow: id })));

/** Only the routing workflows: the harness also installs its own fixtures, which have no routing line. */
describe("POST /api/prompt/route", () => {
  it("is off when no language model is configured", async () => {
    harness = await createHarness({ start: false });
    await addRoutableWorkflows(harness);
    const res = await route(asUser(harness, ALICE), "an ink drawing of an owl");
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not set up/);
  });

  it("returns the workflow the model picked, and shows the model only ids and routing lines", async () => {
    const { alice, fake } = await setup(pick("route-alt"));
    const res = await route(alice, "an ink drawing of an owl on a rooftop");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ workflowId: "route-alt", modifiers: [], source: "model" });

    const messages = fake.calls[0]?.body.messages as { role: string; content: string }[];
    expect(messages[1]).toEqual({ role: "user", content: "an ink drawing of an owl on a rooftop" });
    const shown = messages[0]?.content ?? "";
    expect(shown).toContain("route-alt: ink drawings and sketches");
    expect(shown).not.toContain("route-spicy");
    expect(shown).not.toMatch(/nsfw|safetensors|nodeId/i);
  });

  it("falls back to the mode's default on a slow, broken or unusable answer", async () => {
    for (const answer of [
      json(200, completion("I would use the alt one.")),
      json(200, completion('{"workflow":"not-a-workflow"}')),
      json(500, {}),
    ] satisfies Answer[]) {
      const { alice } = await setup(answer);
      const res = await route(alice, "something");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        workflowId: "route-default",
        modifiers: [],
        source: "fallback",
      });
      expect(harness?.warnings.join("\n")).toMatch(/\[route\] used the default workflow: /);
      await harness?.close();
      await upstream?.close();
    }
  });

  it("never offers the NSFW workflow until NSFW is on", async () => {
    const { alice } = await setup(pick("route-spicy"));
    const res = await route(alice, "a nude woman, photo");
    expect(res.body).toMatchObject({ workflowId: "route-default", source: "fallback" });
  });

  it("keeps an NSFW pick only when the prompt has an explicit term", async () => {
    const withTerm = await setup(pick("route-spicy"), { nsfwVisible: true });
    const explicit = await route(withTerm.alice, "a nude woman, photo");
    expect(explicit.body).toMatchObject({ workflowId: "route-spicy", source: "model" });
    expect(withTerm.fake.calls).toHaveLength(1);
    await harness?.close();
    await upstream?.close();

    const without = await setup(pick("route-spicy"), { nsfwVisible: true });
    const ordinary = await route(without.alice, "a woman in a bikini on a beach, photo");
    expect(ordinary.body).toMatchObject({ workflowId: "route-default", source: "fallback" });
    expect(without.fake.calls).toHaveLength(2); // asked again without the NSFW workflow
  });

  it("moves a pick to its NSFW twin when the prompt has an explicit word and NSFW is on", async () => {
    const on = await setup(pick("route-default"), { nsfwVisible: true });
    const sexy = await route(on.alice, "a sexy warlock, photo");
    expect(sexy.body).toMatchObject({ workflowId: "route-spicy", source: "model" });
    const plain = await route(on.alice, "a woman in a bikini on a beach, photo");
    expect(plain.body).toMatchObject({ workflowId: "route-default", source: "model" });
    await harness?.close();
    await upstream?.close();

    const off = await setup(pick("route-default"));
    const hidden = await route(off.alice, "a sexy warlock, photo");
    expect(hidden.body).toMatchObject({ workflowId: "route-default", source: "model" });
  });

  it("answers 404 when nothing can run for the request", async () => {
    const { alice } = await setup(pick("route-alt"));
    expect((await route(alice, "a clip", { mode: "video" })).status).toBe(404);
    expect((await route(alice, "edit this", { imageCount: 3 })).status).toBe(404);
  });

  it("rejects a malformed request", async () => {
    const { alice } = await setup(pick("route-alt"));
    expect((await alice.post("/api/prompt/route").send({ prompt: "x" })).status).toBe(400);
    expect((await route(alice, "x", { extra: true })).status).toBe(400);
  });

  it("has its own rate limit, separate from Enhance", async () => {
    const { alice } = await setup(pick("route-alt"));
    for (let i = 0; i < LIMITS.promptRouteRateLimit.hits; i += 1) {
      expect((await route(alice, "an ink drawing of an owl")).status).toBe(200);
    }
    expect((await route(alice, "an ink drawing of an owl")).status).toBe(429);
    expect((await alice.post("/api/prompt/enhance").send({ prompt: "a fox" })).status).not.toBe(
      429,
    );
  });
});

const MODS_FIXTURE = path.resolve(import.meta.dirname, "../test/fixtures/fixture-modifiers");

describe("POST /api/prompt/route LoRAs", () => {
  async function setupMods(secondAnswer: string) {
    let call = 0;
    const answer: Answer = (res, req) =>
      json(
        200,
        completion(call++ === 0 ? JSON.stringify({ workflow: "route-mods" }) : secondAnswer),
      )(res, req);
    const fake = await startFakeLlm(answer);
    const h = await createHarness({
      start: false,
      llm: { url: fake.url, apiKey: undefined, model: "test-model", timeoutMs: 5_000 },
    });
    upstream = fake;
    harness = h;
    const source = JSON.parse(fs.readFileSync(path.join(MODS_FIXTURE, "manifest.json"), "utf8"));
    const params = source.params.map((param: { type: string }) =>
      param.type === "modifiers"
        ? {
            ...param,
            maxCount: 3,
            choices: [
              {
                value: "alpha",
                label: "Alpha",
                file: "a.safetensors",
                strength: 0.6,
                tips: "Works best below 0.7",
              },
              { value: "beta", label: "Beta", file: "b.safetensors" },
              { value: "gamma", label: "Gamma", file: "c.safetensors", strength: 3 },
            ],
          }
        : param,
    );
    const dir = path.join(h.services.config.workflowsDir, "route-mods");
    fs.cpSync(MODS_FIXTURE, dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "manifest.json"),
      JSON.stringify({
        ...source,
        id: "route-mods",
        params,
        useWhen: "anything",
        routeDefault: true,
      }),
    );
    // A workflow with LoRAs is only ready when ComfyUI lists the files.
    h.comfy.objectInfo.ImageScaleBy = { input: { required: {} } };
    h.comfy.objectInfo.PreviewImage = { input: { required: {} } };
    h.comfy.objectInfo.LoraLoader = {
      input: { required: { lora_name: [["a.safetensors", "b.safetensors", "c.safetensors"]] } },
    };
    await h.services.ctx.registry.refresh();
    const entry = h.services.ctx.registry.list().find((w) => w.id === "route-mods");
    if (!entry?.available) throw new Error(`route-mods not ready: ${entry?.unavailableReason}`);
    return { alice: asUser(h, ALICE), fake };
  }

  it("returns each pick with its recommended strength, within the workflow's range", async () => {
    const { alice } = await setupMods('["alpha", "beta", "gamma"]');
    const res = await route(alice, "a lighthouse");
    expect(res.status).toBe(200);
    expect(res.body.modifiers).toEqual([
      { id: "alpha", strength: 0.6 }, // the LoRA's own
      { id: "beta", strength: 0.5 }, // none of its own: the workflow's default
      { id: "gamma", strength: 1.5 }, // asked for 3, kept to the range
    ]);
  });

  it("shows the model each LoRA's tips, and nothing about files", async () => {
    const { alice, fake } = await setupMods("[]");
    await route(alice, "a lighthouse");
    const second = fake.calls[1]?.body.messages as { role: string; content: string }[];
    const shown = second[0]?.content ?? "";
    expect(shown).toContain("Works best below 0.7");
    expect(shown).not.toContain("safetensors");
  });
});
