// @vitest-environment jsdom
import type { PublicWorkflow } from "@comfy/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../../components/Toasts";
import { exampleWorkflow, loraWorkflow } from "../../../test/fixtures";
import { SETTINGS_KEY } from "../../settings/hooks/useSettings";
import { WORKFLOWS_KEY } from "../../workflows/hooks/useWorkflows";
import { CreateFormProvider } from "./CreateFormProvider";
import { useCreateForm } from "./useCreateForm";
import { type TriggerWords, useTriggerWords } from "./useTriggerWords";

interface Latest {
  values?: Record<string, unknown>;
  setValue?: (paramId: string, value: unknown) => void;
  selectWorkflow?: (workflowId: string) => void;
  triggers?: TriggerWords;
}

function Probe({ latest }: { latest: Latest }) {
  const form = useCreateForm();
  latest.values = form.values;
  latest.setValue = form.setValue;
  latest.selectWorkflow = form.selectWorkflow;
  latest.triggers = useTriggerWords(form);
  return null;
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup(workflows: PublicWorkflow[] = [loraWorkflow]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(WORKFLOWS_KEY, workflows);
  queryClient.setQueryData(SETTINGS_KEY, { nsfwVisible: false });
  const latest: Latest = {};
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <CreateFormProvider>
          <Probe latest={latest} />
        </CreateFormProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  const type = (prompt: string): void => {
    act(() => latest.setValue?.("prompt", prompt));
    act(() => vi.advanceTimersByTime(500));
  };
  const on = (): string[] =>
    ((latest.values?.modifiers ?? []) as { id: string }[]).map((entry) => entry.id);
  const triggers = (): TriggerWords => latest.triggers as TriggerWords;
  return { type, on, triggers, latest };
}

describe("trigger-word LoRAs", () => {
  it("adds after a pause, can be undone, and keeps removed ones off until the prompt restarts", () => {
    const { type, on, triggers, latest } = setup();

    act(() => latest.setValue?.("prompt", "a vivid gammaword fox"));
    act(() => vi.advanceTimersByTime(400));
    expect(on()).toEqual([]);
    act(() => vi.advanceTimersByTime(100));
    // The NSFW LoRA is hidden for this person, so its trigger word does nothing.
    expect(on()).toEqual(["alpha"]);
    expect(latest.values?.modifiers).toEqual([{ id: "alpha", strength: 0.8 }]);
    expect(triggers().added).toEqual([{ id: "alpha", label: "Alpha Style" }]);

    act(() => triggers().undo());
    expect(on()).toEqual([]);
    expect(triggers().added).toEqual([]);
    type("a vivid gammaword fox, b3ta");
    expect(on()).toEqual(["beta"]);

    // Removed by hand in the settings: stays off while this prompt goes on.
    act(() => triggers().setSetting("modifiers", []));
    type("a vivid fox, b3ta, at night");
    expect(on()).toEqual([]);

    // A cleared prompt (or a sent one) starts over.
    type("");
    type("a vivid owl");
    expect(on()).toEqual(["alpha"]);

    // So does a prompt put in from the Prompts sheet.
    act(() => triggers().setSetting("modifiers", []));
    act(() => triggers().replacePrompt("a soft glow, b3ta"));
    act(() => vi.advanceTimersByTime(500));
    expect(on()).toEqual(["alpha", "beta"]);
    expect(triggers().added.map((entry) => entry.label)).toEqual(["Alpha Style", "B3TA"]);
  });

  it("adds when typing starts right after switching workflow", () => {
    const { on, latest } = setup([exampleWorkflow, loraWorkflow]);
    act(() => latest.selectWorkflow?.("loras"));
    act(() => latest.setValue?.("prompt", "a vivid fox"));
    act(() => vi.advanceTimersByTime(500));
    expect(on()).toEqual(["alpha"]);
  });

  it("keeps a removed LoRA off after switching workflow and back", () => {
    const { type, on, triggers, latest } = setup([exampleWorkflow, loraWorkflow]);
    act(() => latest.selectWorkflow?.("loras"));
    type("a vivid fox");
    act(() => triggers().setSetting("modifiers", []));
    act(() => latest.selectWorkflow?.("example"));
    act(() => vi.advanceTimersByTime(500));
    act(() => latest.selectWorkflow?.("loras"));
    act(() => vi.advanceTimersByTime(500));
    expect(latest.values?.prompt).toBe("a vivid fox");
    expect(on()).toEqual([]);
    type("a vivid fox at night");
    expect(on()).toEqual([]);
  });

  it("leaves a LoRA already on as it is", () => {
    const { type, on, latest } = setup();
    act(() => latest.setValue?.("modifiers", [{ id: "beta", strength: 0.3 }]));
    type("b3ta, vivid");
    expect(on()).toEqual(["beta", "alpha"]);
    expect(latest.values?.modifiers).toEqual([
      { id: "beta", strength: 0.3 },
      { id: "alpha", strength: 0.55 },
    ]);
  });
});
