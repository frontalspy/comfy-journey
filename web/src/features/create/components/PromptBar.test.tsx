// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../../components/Toasts";
import type { MediaMode } from "../mediaMode";
import { PromptBar } from "./PromptBar";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderBar(
  finePointer: boolean,
  prompt = "a fox",
  mode?: MediaMode,
  attachBlockedReason?: string,
) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: finePointer, media: query }));
  const onSubmit = vi.fn();
  const onPromptChange = vi.fn();
  const onModeChange = vi.fn();
  render(
    <ToastProvider>
      <PromptBar
        prompt={prompt}
        placeholder=""
        onPromptChange={onPromptChange}
        onSubmit={onSubmit}
        onOpenSettings={() => {}}
        onOpenPrompts={() => {}}
        blocker={undefined}
        submitting={false}
        summary=""
        attachedIds={[]}
        onAttachedIdsChange={() => {}}
        mode={mode}
        onModeChange={onModeChange}
        attachBlockedReason={attachBlockedReason}
      />
    </ToastProvider>,
  );
  return { onSubmit, onPromptChange, onModeChange, input: screen.getByLabelText("Prompt") };
}

describe("Attach pictures", () => {
  it("is off, with the reason, while Quick draft is on", () => {
    renderBar(true, "a fox", "video", "Quick draft makes videos from text only");
    const input = document.querySelector<HTMLInputElement>("input[type=file]");
    expect(input?.disabled).toBe(true);
    expect(screen.getByTitle("Quick draft makes videos from text only")).toBeTruthy();
    cleanup();
    renderBar(true, "a fox", "video");
    expect(document.querySelector<HTMLInputElement>("input[type=file]")?.disabled).toBe(false);
  });
});

describe("Images / Videos switch", () => {
  it("is a switch that is on for videos, and flips the mode when pressed", () => {
    const { onModeChange } = renderBar(true, "a fox", "image");
    const toggle = screen.getByRole("switch", { name: "Make videos" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    expect(onModeChange).toHaveBeenCalledWith("video");
    cleanup();

    const video = renderBar(true, "a fox", "video");
    const on = screen.getByRole("switch", { name: "Make videos" });
    expect(on.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(on);
    expect(video.onModeChange).toHaveBeenCalledWith("image");
  });

  it("is left out when there is no mode to switch, and marks whether the box has text", () => {
    renderBar(true, "a fox");
    expect(screen.queryByRole("switch")).toBeNull();
    cleanup();
    renderBar(true, "a fox", "image");
    expect(screen.getByRole("switch").getAttribute("data-has-text")).toBe("true");
    cleanup();
    renderBar(true, "", "image");
    expect(screen.getByRole("switch").getAttribute("data-has-text")).toBe("false");
  });
});

describe("Clear prompt", () => {
  it("empties the prompt and keeps the cursor in the box", () => {
    const { onPromptChange, input } = renderBar(true);
    fireEvent.click(screen.getByRole("button", { name: "Clear prompt" }));
    expect(onPromptChange).toHaveBeenCalledWith("");
    expect(document.activeElement).toBe(input);
  });

  it("is not offered when the box is empty", () => {
    renderBar(true, "");
    expect(screen.queryByRole("button", { name: "Clear prompt" })).toBeNull();
  });
});

describe("Enter in the prompt", () => {
  it("submits with a mouse, and Shift+Enter does not", () => {
    const { onSubmit, input } = renderBar(true);
    expect(input.getAttribute("enterkeyhint")).toBe("send");
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("types a newline on touch; the Create button submits", () => {
    const { onSubmit, input } = renderBar(false);
    expect(input.getAttribute("enterkeyhint")).toBe("enter");
    expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(true); // default not prevented
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /create/i }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });
});
