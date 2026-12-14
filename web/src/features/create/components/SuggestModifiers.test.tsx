// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { comfyApi } from "../../../api/comfyApi";
import { loraWorkflow } from "../../../test/fixtures";
import { withoutNsfwChoices } from "../../workflows/nsfwChoices";
import { modifiersParam } from "../triggerWords";
import { SuggestModifiers } from "./SuggestModifiers";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// The menu as a person with NSFW content off sees it.
const param = modifiersParam(withoutNsfwChoices([loraWorkflow])[0]);
if (!param) throw new Error("fixture has no modifiers param");

function renderSuggest(options: { available?: boolean; prompt?: string; value?: unknown } = {}) {
  const onChange = vi.fn();
  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <SuggestModifiers
        available={options.available ?? true}
        prompt={options.prompt ?? "a moody soft glow"}
        workflowId="loras"
        param={param as NonNullable<typeof param>}
        value={options.value ?? []}
        onChange={onChange}
      />
    </QueryClientProvider>,
  );
  return { onChange };
}

const button = () => screen.getByRole("button", { name: /suggest loras|suggesting/i });

describe("Suggest LoRAs", () => {
  it("is hidden without a language model or a prompt", () => {
    renderSuggest({ available: false });
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    renderSuggest({ prompt: "   " });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the suggestions as chips that add only when tapped, ignoring unknown ids", async () => {
    let answer: (ids: string[]) => void = () => undefined;
    const call = vi.spyOn(comfyApi, "suggestModifiers").mockReturnValue(
      new Promise((resolve) => {
        answer = (ids) => resolve({ ids });
      }),
    );
    const { onChange } = renderSuggest({ value: [{ id: "beta", strength: 1 }] });

    fireEvent.click(button());
    expect(await screen.findByText("Looking for LoRAs that fit…")).toBeTruthy();
    expect(button()).toHaveProperty("disabled", true);
    expect(call.mock.calls[0]?.[0]).toEqual({ prompt: "a moody soft glow", workflowId: "loras" });

    answer(["gamma", "alpha", "nope", "beta"]);
    const chip = await screen.findByRole("button", { name: "Alpha Style" });
    // Hidden (NSFW), unknown and already-on LoRAs are not offered.
    expect(screen.queryByRole("button", { name: /gamma|nope|b3ta/i })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(chip);
    expect(onChange).toHaveBeenCalledWith([
      { id: "beta", strength: 1 },
      { id: "alpha", strength: 0.8 },
    ]);
  });

  it("says so when nothing fits", async () => {
    vi.spyOn(comfyApi, "suggestModifiers").mockResolvedValue({ ids: ["gamma"] });
    renderSuggest();
    fireEvent.click(button());
    expect(await screen.findByText("No LoRAs fit this prompt.")).toBeTruthy();
  });

  it("shows the error inline and can try again", async () => {
    vi.spyOn(comfyApi, "suggestModifiers").mockRejectedValue(
      new Error("The language model took too long to answer."),
    );
    renderSuggest();
    fireEvent.click(button());
    expect(await screen.findByText("The language model took too long to answer.")).toBeTruthy();
    expect(button()).toHaveProperty("disabled", false);
  });
});
