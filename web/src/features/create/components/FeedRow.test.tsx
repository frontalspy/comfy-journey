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

function renderRow(group: FeedGroup) {
  const onDeleteRun = vi.fn();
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
        first={false}
      />
    </ul>,
  );
  return onDeleteRun;
}

describe("deleting a run from the feed", () => {
  it("takes two presses on a finished run, and passes the run on", () => {
    const onDeleteRun = renderRow(groupWith("done"));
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
});
