// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../../components/Toasts";
import { PromptBar } from "./PromptBar";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderBar(finePointer: boolean, prompt = "a fox") {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: finePointer, media: query }));
  const onSubmit = vi.fn();
  const onPromptChange = vi.fn();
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
      />
    </ToastProvider>,
  );
  return { onSubmit, onPromptChange, input: screen.getByLabelText("Prompt") };
}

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
