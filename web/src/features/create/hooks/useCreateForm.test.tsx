// @vitest-environment jsdom
import type { Job, PublicWorkflow } from "@comfy/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comfyApi } from "../../../api/comfyApi";
import { ToastProvider } from "../../../components/Toasts";
import { exampleWorkflow } from "../../../test/fixtures";
import { SETTINGS_KEY } from "../../settings/hooks/useSettings";
import { WORKFLOWS_KEY } from "../../workflows/hooks/useWorkflows";
import { HISTORY_KEY } from "../promptLibrary";
import { CreateFormProvider } from "./CreateFormProvider";
import { type CreateForm, useCreateForm } from "./useCreateForm";

const job: Job = {
  id: "job1",
  workflowId: "example",
  status: "queued",
  progress: null,
  error: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  startedAt: null,
  finishedAt: null,
  imageIds: [],
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Probe({ latest }: { latest: { form?: CreateForm } }) {
  latest.form = useCreateForm();
  return null;
}

function setup(workflows: PublicWorkflow[] = [exampleWorkflow]): () => CreateForm {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(WORKFLOWS_KEY, workflows);
  queryClient.setQueryData(SETTINGS_KEY, { nsfwVisible: false });
  const latest: { form?: CreateForm } = {};
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <CreateFormProvider>
          <Probe latest={latest} />
        </CreateFormProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return () => latest.form as CreateForm;
}

const history = (): unknown => JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "null");

async function submit(form: () => CreateForm, prompt: string): Promise<boolean> {
  act(() => form().setValue("prompt", prompt));
  let accepted = false;
  await act(async () => {
    accepted = await form().submit();
  });
  return accepted;
}

describe("prompt history", () => {
  it("records only prompts the server accepted, newest first, without repeats", async () => {
    const createJob = vi.spyOn(comfyApi, "createJob").mockRejectedValueOnce(new Error("Busy"));
    const form = setup();

    expect(await submit(form, "rejected fox")).toBe(false);
    expect(history()).toBeNull();

    createJob.mockResolvedValue(job);
    expect(await submit(form, "  a fox  ")).toBe(true);
    expect(await submit(form, "an owl")).toBe(true);
    expect(await submit(form, "a fox")).toBe(true);
    expect(history()).toEqual(["a fox", "an owl"]);
    expect(form().values.prompt).toBe("");
  });
});

describe("applying a style preset", () => {
  it("selects its workflow with validated settings, keeping the prompt and the seed", () => {
    const other: PublicWorkflow = { ...exampleWorkflow, id: "other", name: "Other" };
    const form = setup([exampleWorkflow, other]);
    act(() => form().setValue("prompt", "a fox"));

    act(() =>
      form().applyPreset({
        id: "p1",
        name: "Tall",
        workflowId: "other",
        values: { width: 640, height: 99999, seed: 5, prompt: "ignored" },
      }),
    );
    expect(form().workflow?.id).toBe("other");
    expect(form().values).toMatchObject({ prompt: "a fox", width: 640, height: 1536, seed: -1 });
  });

  it("does nothing for a preset whose workflow is gone", () => {
    const form = setup();
    act(() => form().setValue("width", 768));
    act(() =>
      form().applyPreset({ id: "p", name: "Old", workflowId: "gone", values: { width: 640 } }),
    );
    expect(form().workflow?.id).toBe("example");
    expect(form().values.width).toBe(768);
  });
});
