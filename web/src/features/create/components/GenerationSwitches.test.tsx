// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GenerationSwitches } from "./GenerationSwitches";

afterEach(cleanup);

describe("GenerationSwitches", () => {
  it("shows only the switches it is given", () => {
    render(<GenerationSwitches />);
    expect(screen.queryByRole("switch")).toBeNull();
    cleanup();
    render(<GenerationSwitches quickDraft={{ checked: false, onChange: () => {} }} />);
    expect(screen.getByRole("switch", { name: "Quick draft" })).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "Enhance prompt" })).toBeNull();
  });

  it("reports a change", () => {
    const onChange = vi.fn();
    render(<GenerationSwitches enhance={{ checked: false, onChange }} />);
    fireEvent.click(screen.getByRole("switch", { name: "Enhance prompt" }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("is off and locked, with the reason, when it cannot be used", () => {
    const onChange = vi.fn();
    render(
      <GenerationSwitches
        enhance={{ checked: true, onChange, disabledReason: "Not used with reference pictures." }}
      />,
    );
    const toggle = screen.getByRole("switch", { name: "Enhance prompt" }) as HTMLInputElement;
    expect(toggle.disabled).toBe(true);
    expect(toggle.checked).toBe(false);
    expect(screen.getByText("Not used with reference pictures.")).toBeTruthy();
  });
});
