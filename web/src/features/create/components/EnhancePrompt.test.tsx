// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { comfyApi } from "../../../api/comfyApi";
import { EnhancePrompt } from "./EnhancePrompt";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderEnhance(values: Record<string, unknown>) {
  const onAcceptSuggestion = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      <EnhancePrompt
        prompt="a baker hands over a loaf"
        workflowKind="txt2img"
        workflowId="fixture-enhance"
        values={values}
        onAcceptSuggestion={onAcceptSuggestion}
      />
    </QueryClientProvider>,
  );
  return onAcceptSuggestion;
}

describe("EnhancePrompt", () => {
  it("sends the workflow and the form values, and offers the suggestion", async () => {
    const enhancePrompt = vi
      .spyOn(comfyApi, "enhancePrompt")
      .mockResolvedValue({ prompt: "a baker hands over a warm loaf at dawn" });
    const accept = renderEnhance({ width: 640 });

    fireEvent.click(screen.getByRole("button", { name: "Enhance prompt" }));
    const use = await screen.findByRole("button", { name: "Use this" });
    expect(enhancePrompt.mock.calls[0]?.[0]).toEqual({
      prompt: "a baker hands over a loaf",
      workflowKind: "txt2img",
      workflowId: "fixture-enhance",
      values: { width: 640 },
    });
    fireEvent.click(use);
    expect(accept).toHaveBeenCalledWith("a baker hands over a warm loaf at dawn");
  });

  it("leaves values out when there are none", async () => {
    const enhancePrompt = vi.spyOn(comfyApi, "enhancePrompt").mockResolvedValue({ prompt: "x" });
    renderEnhance({});

    fireEvent.click(screen.getByRole("button", { name: "Enhance prompt" }));
    await screen.findByRole("button", { name: "Use this" });
    expect(enhancePrompt.mock.calls[0]?.[0]).not.toHaveProperty("values");
  });

  it("says so, and offers nothing, when the prompt was left as it was", async () => {
    vi.spyOn(comfyApi, "enhancePrompt").mockResolvedValue({
      prompt: "a baker hands over a loaf",
      changed: false,
    });
    renderEnhance({});

    fireEvent.click(screen.getByRole("button", { name: "Enhance prompt" }));
    expect(await screen.findByText("Already detailed, left as it was.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use this" })).toBeNull();
  });
});
