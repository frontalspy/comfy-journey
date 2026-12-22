// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModifierPicker } from "./ModifierPicker";

afterEach(cleanup);

const choices = [
  { value: "alpha", label: "Alpha look", description: "Soft light", triggerWords: ["alpha"] },
  { value: "beta", label: "Beta look", description: "Hard shadows", triggerWords: ["beta style"] },
  { value: "gamma", label: "Gamma look" },
];

describe("ModifierPicker", () => {
  it("lists nothing until it is opened, then filters by name, description or trigger word", () => {
    render(<ModifierPicker label="LoRAs" choices={choices} onPick={() => {}} />);
    expect(screen.queryByRole("button", { name: /Alpha look/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Add LoRAs/ }));
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    const search = screen.getByLabelText("Search LoRAs");
    fireEvent.change(search, { target: { value: "shadows" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    fireEvent.change(search, { target: { value: "beta style" } });
    expect(screen.getByRole("button", { name: /Beta look/ })).toBeTruthy();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("Nothing matches.")).toBeTruthy();
  });

  it("picks a choice and closes", () => {
    const onPick = vi.fn();
    render(<ModifierPicker label="LoRAs" choices={choices} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: /Add LoRAs/ }));
    fireEvent.click(screen.getByRole("button", { name: /Gamma look/ }));
    expect(onPick).toHaveBeenCalledWith("gamma");
    expect(screen.queryByLabelText("Search LoRAs")).toBeNull();
  });

  it("closes on Escape in the search box", () => {
    render(<ModifierPicker label="LoRAs" choices={choices} onPick={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Add LoRAs/ }));
    fireEvent.keyDown(screen.getByLabelText("Search LoRAs"), { key: "Escape" });
    expect(screen.queryByLabelText("Search LoRAs")).toBeNull();
  });
});
