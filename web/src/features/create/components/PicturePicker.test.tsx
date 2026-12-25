// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comfyApi } from "../../../api/comfyApi";
import { ToastProvider } from "../../../components/Toasts";
import { MAX_ATTACHMENTS } from "../attachments";
import { PicturePicker } from "./PicturePicker";

vi.mock("../../settings/hooks/useSettings", () => ({ useNsfwVisible: () => true }));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  vi.spyOn(comfyApi, "images").mockImplementation(async ({ source }) => ({
    items: [{ id: `${source}-1`, promptSummary: `${source} one` } as never],
    nextCursor: null,
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderPicker(attachedIds: string[]) {
  const onAttachedIdsChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <PicturePicker
          open
          onClose={() => {}}
          attachedIds={attachedIds}
          onAttachedIdsChange={onAttachedIdsChange}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return onAttachedIdsChange;
}

describe("PicturePicker", () => {
  it("attaches pictures picked from both uploads and generated images, in order", async () => {
    const onChange = renderPicker(["kept"]);
    fireEvent.click(await screen.findByRole("button", { name: "upload one" }));
    fireEvent.click(screen.getByRole("button", { name: "Generated" }));
    fireEvent.click(await screen.findByRole("button", { name: "generated one" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onChange).toHaveBeenCalledWith(["kept", "upload-1", "generated-1"]);
  });

  it("selects no more than the limit", async () => {
    renderPicker(Array.from({ length: MAX_ATTACHMENTS }, (_, i) => `a${i}`));
    const tile = await screen.findByRole<HTMLButtonElement>("button", { name: "upload one" });
    expect(tile.disabled).toBe(true);
  });
});
