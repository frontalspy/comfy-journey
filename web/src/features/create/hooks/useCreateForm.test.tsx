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

function setup(
  workflows: PublicWorkflow[] = [exampleWorkflow],
  options: { routerReady?: boolean } = {},
): () => CreateForm {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(WORKFLOWS_KEY, workflows);
  queryClient.setQueryData(SETTINGS_KEY, { nsfwVisible: false });
  queryClient.setQueryData(["system"], {
    comfyui: "up",
    queueLength: 0,
    gpuQueue: [],
    promptEnhance: options.routerReady === true,
  });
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

describe("Auto routing on Create", () => {
  const other: PublicWorkflow = { ...exampleWorkflow, id: "other", name: "Other" };
  const route = (workflowId: string) => ({ workflowId, modifiers: [], source: "model" as const });

  it("submits to the workflow the router chose, carrying the prompt, and shows it afterwards", async () => {
    const routePrompt = vi.spyOn(comfyApi, "routePrompt").mockResolvedValue(route("other"));
    const createJob = vi.spyOn(comfyApi, "createJob").mockResolvedValue(job);
    const form = setup([exampleWorkflow, other], { routerReady: true });

    expect(await submit(form, "a fox")).toBe(true);
    expect(routePrompt).toHaveBeenCalledWith({ prompt: "a fox", mode: "image", imageCount: 0 });
    expect(createJob.mock.calls[0]?.[0]).toMatchObject({
      workflowId: "other",
      values: { prompt: "a fox" },
    });
    expect(form().workflow?.id).toBe("other");
  });

  it("empties the prompt box while routing, and brings the text back if the job is refused", async () => {
    let answer: (value: ReturnType<typeof route>) => void = () => {};
    vi.spyOn(comfyApi, "routePrompt").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    vi.spyOn(comfyApi, "createJob").mockRejectedValue(new Error("Busy"));
    const form = setup([exampleWorkflow, other], { routerReady: true });
    act(() => form().setValue("prompt", "a fox"));

    let pending: Promise<boolean> = Promise.resolve(true);
    act(() => {
      pending = form().submit();
    });
    expect(form().values.prompt).toBe("");

    await act(async () => {
      answer(route("other"));
      expect(await pending).toBe(false);
    });
    expect(form().workflow?.id).toBe("example");
    expect(form().values.prompt).toBe("a fox");
  });

  it("lets go of attached pictures when Quick draft is turned on", () => {
    const form = setup([exampleWorkflow], { routerReady: true });
    act(() => form().setAttachments(["pic-1", "pic-2"]));
    act(() => form().setQuickDraft(false));
    expect(form().attachments).toEqual(["pic-1", "pic-2"]);
    act(() => form().setQuickDraft(true));
    expect(form().attachments).toEqual([]);
  });

  it("ignores a second press of Create while the router is still answering", async () => {
    let answer: (value: ReturnType<typeof route>) => void = () => {};
    vi.spyOn(comfyApi, "routePrompt").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const createJob = vi.spyOn(comfyApi, "createJob").mockResolvedValue(job);
    const form = setup([exampleWorkflow, other], { routerReady: true });
    act(() => form().setValue("prompt", "a fox"));

    let first: Promise<boolean> = Promise.resolve(false);
    act(() => {
      first = form().submit();
    });
    expect(form().submitting).toBe(true);
    let second = true;
    await act(async () => {
      second = await form().submit();
    });
    expect(second).toBe(false);

    await act(async () => {
      answer(route("other"));
      await first;
    });
    expect(createJob).toHaveBeenCalledTimes(1);
    expect(form().submitting).toBe(false);
  });

  it("leaves a workflow the person chose alone, for one Create", async () => {
    const routePrompt = vi.spyOn(comfyApi, "routePrompt").mockResolvedValue(route("example"));
    const createJob = vi.spyOn(comfyApi, "createJob").mockResolvedValue(job);
    const form = setup([exampleWorkflow, other], { routerReady: true });
    act(() => form().setValue("prompt", "a fox"));
    act(() =>
      form().applyPreset({ id: "p", name: "O", workflowId: "other", values: { width: 640 } }),
    );

    expect(await submit(form, "a fox")).toBe(true);
    expect(routePrompt).not.toHaveBeenCalled();
    expect(createJob.mock.calls[0]?.[0]).toMatchObject({ workflowId: "other" });

    routePrompt.mockClear();
    expect(await submit(form, "an owl")).toBe(true); // the pin ended with that Create
    expect(routePrompt).toHaveBeenCalledTimes(1);
  });

  const editing: PublicWorkflow = {
    ...exampleWorkflow,
    id: "editing",
    name: "Editing",
    kind: "img2img",
    params: [
      ...exampleWorkflow.params,
      { id: "ref", label: "Ref", type: "image", default: null, required: true, advanced: false },
    ],
  };

  it("routes attached pictures to a workflow that takes them and clears them afterwards", async () => {
    const routePrompt = vi.spyOn(comfyApi, "routePrompt").mockResolvedValue(route("editing"));
    const createJob = vi.spyOn(comfyApi, "createJob").mockResolvedValue(job);
    const form = setup([exampleWorkflow, editing], { routerReady: true });
    act(() => form().setAttachments(["pic-1"]));

    expect(await submit(form, "make her smile")).toBe(true);
    expect(routePrompt).toHaveBeenCalledWith({
      prompt: "make her smile",
      mode: "image",
      imageCount: 1,
    });
    expect(createJob.mock.calls[0]?.[0]).toMatchObject({
      workflowId: "editing",
      values: { ref: "pic-1" },
    });
    expect(form().attachments).toEqual([]);
  });

  it("runs a routed upscaler without moving the screen off the prompt box", async () => {
    const upscaler: PublicWorkflow = {
      ...editing,
      id: "upscaler",
      kind: "upscale",
      params: editing.params.filter((param) => param.id === "ref"),
    };
    vi.spyOn(comfyApi, "routePrompt").mockResolvedValue(route("upscaler"));
    const createJob = vi.spyOn(comfyApi, "createJob").mockResolvedValue(job);
    const form = setup([exampleWorkflow, upscaler], { routerReady: true });
    act(() => form().setAttachments(["pic-1"]));

    expect(await submit(form, "upscale this")).toBe(true);
    expect(createJob.mock.calls[0]?.[0]).toMatchObject({
      workflowId: "upscaler",
      values: { ref: "pic-1" },
    });
    expect(form().workflow?.id).toBe("example");
    expect(form().values.prompt).toBe("");
  });

  it("refuses attached pictures when no workflow that takes them can be chosen", async () => {
    const createJob = vi.spyOn(comfyApi, "createJob").mockResolvedValue(job);
    const form = setup([exampleWorkflow, editing]); // the router is not set up
    act(() => form().setAttachments(["pic-1"]));

    expect(await submit(form, "make her smile")).toBe(false);
    expect(createJob).not.toHaveBeenCalled();
    expect(form().attachments).toEqual(["pic-1"]);
  });

  it("uses the workflow on screen when the router fails or is not set up", async () => {
    const routePrompt = vi.spyOn(comfyApi, "routePrompt").mockRejectedValue(new Error("down"));
    const createJob = vi.spyOn(comfyApi, "createJob").mockResolvedValue(job);
    const failing = setup([exampleWorkflow, other], { routerReady: true });
    expect(await submit(failing, "a fox")).toBe(true);
    expect(createJob.mock.calls[0]?.[0]).toMatchObject({ workflowId: "example" });
    cleanup();

    routePrompt.mockClear();
    const off = setup([exampleWorkflow, other]);
    expect(await submit(off, "an owl")).toBe(true);
    expect(routePrompt).not.toHaveBeenCalled();
  });
});

describe("Enhance prompt on Create", () => {
  const enhancing: PublicWorkflow = { ...exampleWorkflow, id: "fixture-enhance", enhance: true };
  const withPicture: PublicWorkflow = {
    ...enhancing,
    id: "fixture-edit",
    kind: "img2img",
    params: [
      ...enhancing.params,
      { id: "ref", label: "Ref", type: "image", default: null, required: false, advanced: false },
    ],
  };

  beforeEach(() => {
    vi.spyOn(comfyApi, "routePrompt").mockRejectedValue(new Error("down"));
  });

  it("asks for enhancement only when the toggle is on and the workflow supports it", async () => {
    const createJob = vi.spyOn(comfyApi, "createJob").mockResolvedValue(job);
    const form = setup([enhancing], { routerReady: true });

    expect(await submit(form, "a baker hands over a loaf")).toBe(true);
    expect(createJob.mock.calls[0]?.[0]).not.toHaveProperty("enhance");

    act(() => form().setEnhance(true));
    expect(await submit(form, "a baker hands over a loaf")).toBe(true);
    expect(createJob.mock.calls[1]?.[0]).toMatchObject({ enhance: true });
  });

  it("does not ask for a workflow without enhance, nor when the prompt help is off", async () => {
    const createJob = vi.spyOn(comfyApi, "createJob").mockResolvedValue(job);
    const plain = setup([exampleWorkflow], { routerReady: true });
    act(() => plain().setEnhance(true));
    expect(await submit(plain, "a baker hands over a loaf")).toBe(true);
    expect(createJob.mock.calls[0]?.[0]).not.toHaveProperty("enhance");
    cleanup();

    const off = setup([enhancing]);
    act(() => off().setEnhance(true));
    expect(await submit(off, "a baker hands over a loaf")).toBe(true);
    expect(createJob.mock.calls[1]?.[0]).not.toHaveProperty("enhance");
  });

  it("does not ask while a picture is attached", async () => {
    const createJob = vi.spyOn(comfyApi, "createJob").mockResolvedValue(job);
    const form = setup([withPicture], { routerReady: true });
    act(() => form().setEnhance(true));
    act(() => form().setAttachments(["pic-1"]));

    expect(await submit(form, "make her smile")).toBe(true);
    expect(createJob.mock.calls[0]?.[0]).toMatchObject({ values: { ref: "pic-1" } });
    expect(createJob.mock.calls[0]?.[0]).not.toHaveProperty("enhance");
  });

  it("remembers the toggle across a remount", () => {
    vi.useFakeTimers();
    try {
      const first = setup([enhancing], { routerReady: true });
      act(() => first().setEnhance(true));
      act(() => vi.advanceTimersByTime(500));
      cleanup();

      const second = setup([enhancing], { routerReady: true });
      expect(second().enhance).toBe(true);
    } finally {
      vi.useRealTimers();
    }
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
