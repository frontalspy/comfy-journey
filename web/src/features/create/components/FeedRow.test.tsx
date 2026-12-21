// @vitest-environment jsdom
import type { Job } from "@comfy/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ImageActions } from "../../media/hooks/useImageActions";
import type { FeedGroup } from "../feedModel";
import { FeedRow } from "./FeedRow";

afterEach(cleanup);

function groupWith(status: Job["status"]): FeedGroup {
  const job: Job = {
    id: "job-1",
    workflowId: "w",
    status,
    progress: null,
    error: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    startedAt: null,
    finishedAt: null,
    imageIds: [],
  };
  return { jobId: job.id, createdAt: job.createdAt, job, meta: undefined, images: [] };
}

function renderRow(group: FeedGroup, canEdit = true, canRunFullQuality = false) {
  const onDeleteRun = vi.fn();
  const onEditRun = vi.fn();
  const onRunFullQuality = vi.fn();
  render(
    <ul>
      <FeedRow
        group={group}
        workflowName="Example"
        actions={{} as unknown as ImageActions}
        onOpen={() => {}}
        onRetry={() => {}}
        onDismiss={() => {}}
        onDeleteRun={onDeleteRun}
        canEdit={canEdit}
        onEditRun={onEditRun}
        canRunFullQuality={canRunFullQuality}
        onRunFullQuality={onRunFullQuality}
        first={false}
      />
    </ul>,
  );
  return { onDeleteRun, onEditRun, onRunFullQuality };
}

describe("deleting a run from the feed", () => {
  it("takes two presses on a finished run, and passes the run on", () => {
    const { onDeleteRun } = renderRow(groupWith("done"));
    fireEvent.click(screen.getByRole("button", { name: "Delete this run" }));
    expect(onDeleteRun).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm: Delete this run" }));
    expect(onDeleteRun).toHaveBeenCalledTimes(1);
    expect(onDeleteRun.mock.calls[0]?.[0]).toMatchObject({ jobId: "job-1" });
  });

  it("is not offered while the run is still going", () => {
    renderRow(groupWith("running"));
    expect(screen.queryByRole("button", { name: "Delete this run" })).toBeNull();
  });

  it("offers Edit for a finished run with a prompt, and passes the run on", () => {
    const { onEditRun } = renderRow(groupWith("done"));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(onEditRun.mock.calls[0]?.[0]).toMatchObject({ jobId: "job-1" });
  });

  it("offers Full quality only on a finished draft run", () => {
    const { onRunFullQuality } = renderRow(groupWith("done"), true, true);
    fireEvent.click(screen.getByRole("button", { name: /Full quality/ }));
    expect(onRunFullQuality.mock.calls[0]?.[0]).toMatchObject({ jobId: "job-1" });
    cleanup();
    renderRow(groupWith("done"));
    expect(screen.queryByRole("button", { name: /Full quality/ })).toBeNull();
    cleanup();
    renderRow(groupWith("running"), true, true);
    expect(screen.queryByRole("button", { name: /Full quality/ })).toBeNull();
  });

  it("hides Edit while running, and for a run with no prompt", () => {
    renderRow(groupWith("running"));
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    cleanup();
    renderRow(groupWith("done"), false);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });
});
