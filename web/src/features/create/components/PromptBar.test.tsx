// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../../components/Toasts";
import { PromptBar } from "./PromptBar";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderBar(finePointer: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: finePointer, media: query }));
  const onSubmit = vi.fn();
  render(
    <ToastProvider>
      <PromptBar
        prompt="a fox"
        placeholder=""
        onPromptChange={() => {}}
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
  return { onSubmit, input: screen.getByLabelText("Prompt") };
}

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
