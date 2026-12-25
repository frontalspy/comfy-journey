import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SortableThumbs } from "./SortableThumbs";

function Harness() {
  const [ids, setIds] = useState(["a", "b", "c"]);
  return (
    <SortableThumbs
      ids={ids}
      onIdsChange={setIds}
      itemName="Image"
      removeLabel={(position) => `Remove ${position}`}
    />
  );
}

const order = (): string[] =>
  screen.getAllByRole("img").map((img) => img.getAttribute("src")?.split("/")[3] ?? "");
const handle = (position: number): HTMLElement =>
  screen.getByRole("button", { name: `Move image ${position} of 3` });

describe("SortableThumbs", () => {
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(document, "elementFromPoint");
  });

  it("moves a picture with the arrow keys and stops at the ends", () => {
    render(<Harness />);
    fireEvent.keyDown(handle(1), { key: "ArrowLeft" });
    expect(order()).toEqual(["a", "b", "c"]);
    fireEvent.keyDown(handle(1), { key: "ArrowRight" });
    expect(order()).toEqual(["b", "a", "c"]);
  });

  it("moves a dragged picture to the one under the pointer, until release", () => {
    render(<Harness />);
    const target = screen.getAllByRole("listitem")[2];
    document.elementFromPoint = vi.fn(() => target ?? null);
    const list = screen.getByRole("list");
    fireEvent.pointerDown(handle(1), { button: 0 });
    fireEvent.pointerMove(list);
    expect(order()).toEqual(["b", "c", "a"]);
    fireEvent.pointerUp(list);
    document.elementFromPoint = vi.fn(() => screen.getAllByRole("listitem")[0] ?? null);
    fireEvent.pointerMove(list);
    expect(order()).toEqual(["b", "c", "a"]);
  });
});
