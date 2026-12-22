import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { systemPromptFor } from "../prompt/guides.js";
import { asUser, type UserClient } from "../test/asUser.js";
import { progressFrame } from "../test/fakeComfy.js";
import { ALICE, BOB, createHarness, type Harness } from "../test/harness.js";
import { submitJob, waitForStatus } from "../test/jobHelpers.js";
import { uploadPng } from "../test/uploadHelpers.js";

let h: Harness;
let alice: UserClient;
let bob: UserClient;
beforeEach(async () => {
  h = await createHarness({ start: false });
  alice = asUser(h, ALICE);
  bob = asUser(h, BOB);
});
afterEach(async () => {
  await h.close();
});

const WAV = Buffer.concat([
  Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ", "latin1"),
  Buffer.alloc(28),
]);

const upload = (client: UserClient, bytes: Buffer, filename: string) =>
  client.post("/api/uploads").attach("image", bytes, { filename, contentType: "audio/wav" });

type Submitted = { prompt: Record<string, { inputs: Record<string, unknown> }> };

/** Makes the next run finish with a sound and a picture among its outputs. */
function scriptSoundOutput(): void {
  h.comfy.files.set("line.flac", { mime: "audio/flac", bytes: Buffer.from("fLaC-line") });
  h.comfy.files.set("cover.png", { mime: "image/png", bytes: Buffer.from("not-a-real-png") });
  h.comfy.runScript = (promptId) => {
    h.comfy.history.set(promptId, {
      status: { status_str: "success", completed: true },
      outputs: {
        "9": {
          audio: [{ filename: "line.flac", subfolder: "", type: "output" }],
          images: [{ filename: "cover.png", subfolder: "", type: "output" }],
        },
      },
    });
    return [
      progressFrame(promptId, 1, 1),
      { type: "executing", data: { node: null, prompt_id: promptId } },
    ];
  };
}

describe("voice clips", () => {
  it("accepts a sound by its bytes, whatever it is called, and refuses other files", async () => {
    const stored = await upload(alice, WAV, "me.png");
    expect(stored.status).toBe(201);
    expect(stored.body).toMatchObject({ kind: "audio", mime: "audio/wav", hasThumb: false });
    expect((await upload(alice, Buffer.from("just text"), "me.wav")).status).toBe(400);
  });

  it("takes only the person's own sound as a voice", async () => {
    const theirs = (await upload(alice, WAV, "me.wav")).body.id;
    const picture = await uploadPng(bob);
    for (const voice of [theirs, picture.id]) {
      const res = await bob
        .post("/api/jobs")
        .send({ workflowId: "fixture-refs", values: { voice } });
      expect(res.status).toBe(400);
    }
    const asPicture = await alice
      .post("/api/jobs")
      .send({ workflowId: "fixture-refs", values: { refs: [theirs] } });
    expect(asPicture.status).toBe(400);
  });

  it("puts pictures and the voice in one media list", async () => {
    const picture = await uploadPng(alice, "face.png");
    const voice = (await upload(alice, WAV, "me.wav")).body.id;
    const job = await submitJob(alice, {
      workflowId: "fixture-refs",
      values: { refs: [picture.id], voice },
    });
    await h.services.worker.start();
    await waitForStatus(alice, job.id, "done");

    const submitted = h.comfy.submitted.at(-1) as Submitted;
    const media = JSON.parse(String(submitted.prompt["5"]?.inputs.media_state));
    expect(media).toMatchObject([
      { kind: "picture", name: "face.png" },
      { kind: "audio", name: "me.wav", has_audio: true, trim: { start: 0, end: 45 } },
    ]);
    expect(media[1].file).toMatch(/^comfy\/comfy-[0-9a-f-]+\.wav \[input\]$/);
  });
});

describe("sound results", () => {
  it("keeps the sound of a voice workflow and serves it", async () => {
    scriptSoundOutput();
    const job = await submitJob(alice, { workflowId: "fixture-voice", values: {} });
    await h.services.worker.start();
    const done = await waitForStatus(alice, job.id, "done");
    const results = await Promise.all(
      (done.imageIds as string[]).map(async (id) => (await alice.get(`/api/images/${id}`)).body),
    );
    const sound = results.find((result) => result.kind === "audio");
    expect(sound).toMatchObject({ mime: "audio/flac", width: null, hasThumb: false });
    const file = await alice.get(`/api/images/${sound?.id}/file`);
    expect(file.headers["content-type"]).toBe("audio/flac");
  });

  it("drops the sound any other workflow leaves behind", async () => {
    scriptSoundOutput();
    const job = await submitJob(alice, { workflowId: "fixture-refs", values: {} });
    await h.services.worker.start();
    const done = await waitForStatus(alice, job.id, "done");
    expect(done.imageIds).toHaveLength(1);
  });
});

describe("the video guide with a voice clip", () => {
  it("tells the rewrite to give the clip to the speaker", () => {
    expect(systemPromptFor("video-shots", { phrases: [], voice: true })).toContain("<Audio 1>");
    expect(systemPromptFor("video-shots", { phrases: [] })).not.toContain("<Audio 1>");
  });
});
