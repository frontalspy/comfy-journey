import { afterEach, describe, expect, it } from "vitest";
import { json, startFakeLlm } from "../test/fakeLlm.js";
import { unloadModel, unloadModels } from "./llm.js";

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

const llmAt = (url: string) => ({
  url,
  apiKey: "secret",
  model: "org/router-model",
  timeoutMs: 1_000,
});

describe("unloadModel", () => {
  it("posts the model to /unload with the key", async () => {
    const fake = await startFakeLlm(json(200, {}));
    close = fake.close;
    const warnings: string[] = [];
    await unloadModel(llmAt(fake.url), { warn: (m: string) => warnings.push(m) });
    expect(fake.calls).toEqual([
      {
        authorization: "Bearer secret",
        path: "/v1/unload",
        body: { model_path: "org/router-model" },
      },
    ]);
    expect(warnings).toEqual([]);
  });

  it("stays quiet when the server is busy, does not know the route, or is off", async () => {
    const warnings: string[] = [];
    const log = { warn: (m: string) => warnings.push(m) };
    for (const status of [404, 409]) {
      const fake = await startFakeLlm(json(status, {}));
      await unloadModel(llmAt(fake.url), log);
      await fake.close();
    }
    await unloadModel(llmAt("http://127.0.0.1:9/v1"), log); // nothing listens there
    expect(warnings).toEqual([]);
  });

  it("unloads each distinct model once and collapses duplicates", async () => {
    const fake = await startFakeLlm(json(200, {}));
    close = fake.close;
    const log = { warn: () => {} };
    await unloadModels(
      {
        ...llmAt(fake.url),
        imageEnhanceModel: "org/image-model",
        videoEnhanceModel: "org/router-model",
      },
      log,
    );
    const unloaded = fake.calls.map((call) => call.body.model_path).sort();
    expect(unloaded).toEqual(["org/image-model", "org/router-model"]);

    fake.calls.length = 0;
    await unloadModels(llmAt(fake.url), log);
    expect(fake.calls.map((call) => call.body.model_path)).toEqual(["org/router-model"]);
  });

  it("logs a server error without throwing", async () => {
    const fake = await startFakeLlm(json(500, {}));
    close = fake.close;
    const warnings: string[] = [];
    await unloadModel(llmAt(fake.url), { warn: (m: string) => warnings.push(m) });
    expect(warnings).toEqual(["[llm] could not unload the model (HTTP 500)"]);
  });
});
