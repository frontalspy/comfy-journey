import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import type { LlmConfig } from "../config.js";
import { LIMITS } from "../limits.js";
import { asUser } from "../test/asUser.js";
import { ALICE, createHarness, type Harness } from "../test/harness.js";

const API_KEY = "sk-test-not-a-real-key";

type Answer = (res: ServerResponse, req: IncomingMessage) => void;

interface FakeLlm {
  url: string;
  /** Every request the fake model received. */
  calls: { authorization: string | undefined; path: string; body: Record<string, unknown> }[];
  close(): Promise<void>;
}

/** A stand-in OpenAI-compatible server; `answer` writes each response (or never does). */
async function startFakeLlm(answer: Answer): Promise<FakeLlm> {
  const calls: FakeLlm["calls"] = [];
  const server = createServer((req, res) => {
    let text = "";
    req.on("data", (chunk) => {
      text += String(chunk);
    });
    req.on("end", () => {
      calls.push({
        authorization: req.headers.authorization,
        path: req.url ?? "",
        body: JSON.parse(text) as Record<string, unknown>,
      });
      answer(res, req);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    calls,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

const json =
  (status: number, body: unknown): Answer =>
  (res) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

const completion = (content: string) => ({ choices: [{ message: { content } }] });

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
