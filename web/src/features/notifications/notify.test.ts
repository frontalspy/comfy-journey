import type { JobEvent } from "@comfy/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifyJobEvent, setNotifications } from "./notify";

const showNotification = vi.fn();
const done: JobEvent = { type: "done", jobId: "j1", imageIds: [] };

beforeEach(() => {
  vi.stubGlobal("Notification", {
    permission: "granted",
    requestPermission: async () => "granted",
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register: vi.fn(), getRegistration: async () => ({ showNotification }) },
  });
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "serviceWorker");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  showNotification.mockClear();
});

describe("notifyJobEvent", () => {
  it("notifies about finished and failed jobs while the page is hidden", async () => {
    await setNotifications(true);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await notifyJobEvent(done);
    await notifyJobEvent({ type: "error", jobId: "j2", message: "out of memory" });
    expect(showNotification).toHaveBeenCalledTimes(2);
  });

  it("stays quiet when visible, switched off, or for progress", async () => {
    await setNotifications(true);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    await notifyJobEvent(done);
    hidden.mockReturnValue(true);
    await notifyJobEvent({ type: "progress", jobId: "j1", progress: 0.5 });
    await setNotifications(false);
    await notifyJobEvent(done);
    expect(showNotification).not.toHaveBeenCalled();
  });
});
