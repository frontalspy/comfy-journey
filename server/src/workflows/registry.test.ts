import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WorkflowRegistry } from "./registry.js";

const FIXTURE = path.resolve(import.meta.dirname, "../test/fixtures/fixture-modifiers");
const dirs: string[] = [];

/** A workflows folder whose modifier menu has "gamma" marked nsfw. */
function workflowsDir(workflowNsfw: boolean): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "registry-"));
  dirs.push(root);
  const folder = path.join(root, "fixture-modifiers");
  fs.cpSync(FIXTURE, folder, { recursive: true });
  const file = path.join(folder, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(file, "utf8")) as {
    nsfw?: boolean;
    params: { type: string; choices?: { value: string; nsfw?: boolean }[] }[];
  };
  const menu = manifest.params.find((param) => param.type === "modifiers");
  const gamma = menu?.choices?.find((choice) => choice.value === "gamma");
  if (!gamma) throw new Error("fixture has no gamma modifier");
  gamma.nsfw = true;
  manifest.nsfw = workflowNsfw;
  fs.writeFileSync(file, JSON.stringify(manifest));
  return root;
}

async function modifierValues(allowNsfw: boolean, workflowNsfw: boolean): Promise<string[]> {
  const registry = new WorkflowRegistry(
    workflowsDir(workflowNsfw),
    { objectInfo: async () => ({}) },
    allowNsfw,
  );
  await registry.refresh();
  const param = registry.list()[0]?.params.find((p) => p.type === "modifiers");
  return param?.type === "modifiers" ? param.choices.map((choice) => choice.value) : [];
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("nsfw modifier choices", () => {
  it("are hidden when nsfw workflows are not allowed", async () => {
    expect(await modifierValues(false, true)).not.toContain("gamma");
  });

  it("are listed in an nsfw workflow when nsfw is allowed", async () => {
    expect(await modifierValues(true, true)).toContain("gamma");
  });

  it("are hidden in a workflow that is not nsfw, even when nsfw is allowed", async () => {
    expect(await modifierValues(true, false)).not.toContain("gamma");
  });
});
