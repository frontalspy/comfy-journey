import type { PublicWorkflow } from "@comfy/shared";
import { useMemo } from "react";
import { EmptyState } from "../../../components/EmptyState";
import { QueryBoundary } from "../../../components/QueryBoundary";
import { useLoadMoreSentinel } from "../../../hooks/useLoadMoreSentinel";
import { useCreateJob, useDeleteJob } from "../../jobs/hooks/useJobMutations";
import { useJobs } from "../../jobs/hooks/useJobs";
import { readJobMeta } from "../../jobs/jobMeta";
import { useLightbox } from "../../lightbox/LightboxProvider";
import { useImageActions } from "../../media/hooks/useImageActions";
import { useImages } from "../../media/hooks/useImages";
import { useWorkflows } from "../../workflows/hooks/useWorkflows";
import { buildFeed, type FeedGroup } from "../feedModel";
import { useCreateFormState } from "../hooks/CreateFormProvider";
import { useDismissedJobs } from "../hooks/useDismissedJobs";
import { useEditRun } from "../hooks/useEditRun";
import { type MediaMode, modeOfKind } from "../mediaMode";
import { FeedRow } from "./FeedRow";
import { RoutingRow } from "./RoutingRow";

/** The newest-first feed of the current mode (images or videos) under the prompt bar. */
export function Feed({ mode }: { mode: MediaMode }) {
  const jobs = useJobs();
  const gallery = useImages({});
  const workflows = useWorkflows().data;
  const actions = useImageActions();
  const { openLightbox } = useLightbox();
  const createJob = useCreateJob();
  const deleteJob = useDeleteJob();
  const { canEdit, editRun, canRunFullQuality, runFullQuality } = useEditRun();
  const { dismissed, dismiss } = useDismissedJobs();
  const { routingPrompt } = useCreateFormState();

  // The remembered requests are re-read whenever the job list changes (a new job stores its own first).
  const groups = useMemo(
    () =>
      buildFeed(jobs.data ?? [], gallery.images, readJobMeta(), Date.now()).filter(
        (group) => !dismissed.has(group.jobId) && groupMode(group, workflows) === mode,
      ),
    [jobs.data, gallery.images, dismissed, workflows, mode],
  );

  const sentinel = useLoadMoreSentinel(
    () => void gallery.fetchNextPage(),
    Boolean(gallery.hasNextPage) && !gallery.isFetchingNextPage,
  );

  function retry(group: FeedGroup): void {
    if (!group.meta) return;
    createJob.mutate({
      request: { workflowId: group.meta.workflowId, values: group.meta.values },
      prompt: group.meta.prompt,
    });
    dismiss(group.jobId);
  }

  /** A run with a job row is deleted in one request; pictures whose job is gone one by one. */
  function deleteRun(group: FeedGroup): void {
    if (group.job) deleteJob.mutate(group.job.id);
    else for (const image of group.images) actions.remove(image);
  }

  return (
    <QueryBoundary
      isPending={jobs.isPending || gallery.isPending}
      error={jobs.error ?? gallery.error}
      onRetry={() => {
        void jobs.refetch();
        void gallery.refetch();
      }}
    >
      {groups.length === 0 && routingPrompt === null ? (
        <EmptyState title="Nothing here yet">
          <p>Describe something above and press Create. Your results will collect here.</p>
        </EmptyState>
      ) : (
        <ul className="feed" aria-label="Results">
          {routingPrompt !== null ? (
            <RoutingRow prompt={routingPrompt} ratio={mode === "video" ? 16 / 9 : 1} />
          ) : null}
          {groups.map((group, index) => (
            <FeedRow
              key={group.jobId}
              group={group}
              first={index === 0}
              actions={actions}
              onOpen={openLightbox}
              onRetry={retry}
              onDismiss={dismiss}
              onDeleteRun={deleteRun}
              canEdit={canEdit(group)}
              onEditRun={editRun}
              canRunFullQuality={canRunFullQuality(group)}
              onRunFullQuality={runFullQuality}
            />
          ))}
        </ul>
      )}
      <div ref={sentinel} aria-hidden="true" style={{ height: 1 }} />
      {gallery.isFetchingNextPage ? (
        <div className="empty" role="status">
          <div className="spinner" />
          <span className="sr-only">Loading more</span>
        </div>
      ) : null}
    </QueryBoundary>
  );
}

/** A run is a video run if its workflow is a video one or it made videos; unknown counts as images. */
function groupMode(group: FeedGroup, workflows: PublicWorkflow[] | undefined): MediaMode {
  const first = group.images[0];
  if (first) return first.kind;
  const workflowId = group.job?.workflowId ?? group.meta?.workflowId;
  const kind = workflows?.find((workflow) => workflow.id === workflowId)?.kind;
  return kind ? modeOfKind(kind) : "image";
}
