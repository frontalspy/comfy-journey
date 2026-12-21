// @vitest-environment jsdom
import type { Job, PublicWorkflow } from "@comfy/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { ToastProvider } from "../../../components/Toasts";
import { exampleWorkflow } from "../../../test/fixtures";
import { SETTINGS_KEY } from "../../settings/hooks/useSettings";
import { WORKFLOWS_KEY } from "../../workflows/hooks/useWorkflows";
import type { FeedGroup } from "../feedModel";
import { CreateFormProvider } from "./CreateFormProvider";
import { type CreateForm, useCreateForm } from "./useCreateForm";
import { type EditRun, useEditRun } from "./useEditRun";

afterEach(cleanup);

const other: PublicWorkflow = { ...exampleWorkflow, id: "other", name: "Other" };

function runOf(workflowId: string, values: Record<string, unknown>): FeedGroup {
  const job: Job = {
    id: "j1",
    workflowId,
    status: "failed",
    progress: null,
    error: "boom",
    createdAt: "2026-01-01T00:00:00.000Z",
    startedAt: null,
    finishedAt: null,
    imageIds: [],
  };
  return {
    jobId: job.id,
    createdAt: job.createdAt,
    job,
    meta: { workflowId, prompt: "", values },
    images: [],
  };
}

let latest: { edit?: EditRun; form?: CreateForm } = {};

function Probe() {
  latest.edit = useEditRun();
  latest.form = useCreateForm();
  return null;
}

function setup(workflows: PublicWorkflow[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(WORKFLOWS_KEY, workflows);
  queryClient.setQueryData(SETTINGS_KEY, { nsfwVisible: false });
  latest = {};
  const wrap = (children: ReactNode) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ToastProvider>
          <CreateFormProvider>{children}</CreateFormProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  render(wrap(<Probe />));
  return { edit: () => latest.edit as EditRun, form: () => latest.form as CreateForm };
}

describe("edit a run", () => {
  it("loads the run's workflow, prompt and settings, with a fresh seed", () => {
    window.scrollTo = () => {};
    const view = setup([exampleWorkflow, other]);
    const group = runOf("other", {
      prompt: "a fox in the snow",
      width: 640,
      height: 896,
      seed: 42,
    });
    expect(view.edit().canEdit(group)).toBe(true);
    act(() => view.edit().editRun(group));
    expect(view.form().workflow?.id).toBe("other");
    expect(view.form().values).toMatchObject({
      prompt: "a fox in the snow",
      width: 640,
      height: 896,
      seed: -1,
    });
  });

  it("loads a draft run into its full-quality workflow without submitting", () => {
    window.scrollTo = () => {};
    const draft: PublicWorkflow = { ...exampleWorkflow, id: "draft", draftOf: "example" };
    const view = setup([exampleWorkflow, draft]);
    const group = runOf("draft", { prompt: "a fox in the snow", width: 640, seed: 42 });
    expect(view.edit().canRunFullQuality(group)).toBe(true);
    expect(view.edit().canRunFullQuality(runOf("example", {}))).toBe(false);
    act(() => view.edit().runFullQuality(group));
    expect(view.form().workflow?.id).toBe("example");
    expect(view.form().values).toMatchObject({ prompt: "a fox in the snow", width: 640, seed: -1 });
  });

  it("changes nothing when the run's workflow is gone", () => {
    const view = setup([exampleWorkflow]);
    const group = runOf("removed", { prompt: "x" });
    expect(view.edit().canEdit(group)).toBe(false);
    act(() => view.edit().editRun(group));
    expect(view.form().workflow?.id).toBe("example");
    expect(view.form().values.prompt).toBe("");
  });
});
