import type { AppImage } from "@comfy/shared";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Lightbox from "./Lightbox";

vi.mock("../media/hooks/useImageActions", () => ({ useImageActions: () => ({}) }));
vi.mock("./LightboxPanel", () => ({
  LightboxPanel: ({ position }: { position: string }) => <p>{position}</p>,
}));

const item = (id: string) => ({ id, kind: "image", promptSummary: id }) as AppImage;

describe("Lightbox", () => {
  it("steps with the arrow keys wherever focus is", () => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    render(<Lightbox images={[item("a"), item("b")]} startIndex={0} onClose={vi.fn()} />);
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(screen.getByText("2 of 2")).toBeTruthy();
    fireEvent.keyDown(screen.getByText("2 of 2"), { key: "ArrowLeft" });
    expect(screen.getByText("1 of 2")).toBeTruthy();
  });
});
