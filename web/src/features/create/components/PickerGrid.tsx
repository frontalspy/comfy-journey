import { comfyApi } from "../../../api/comfyApi";
import { ConfirmButton } from "../../../components/ConfirmButton";
import { Icon } from "../../../components/Icon";
import { QueryBoundary } from "../../../components/QueryBoundary";
import { useImageMutations } from "../../media/hooks/useImageMutations";
import { useImages } from "../../media/hooks/useImages";
import { MAX_ATTACHMENTS } from "../attachments";

interface PickerGridProps {
  source: "upload" | "generated";
  selectedIds: string[];
  onToggle: (id: string) => void;
  onDeleted: (id: string) => void;
}

/** Stored pictures to pick from, newest first. Only uploads can be deleted here. */
export function PickerGrid({ source, selectedIds, onToggle, onDeleted }: PickerGridProps) {
  const gallery = useImages({ source, kind: "image" });
  const { remove } = useImageMutations();
  const full = selectedIds.length >= MAX_ATTACHMENTS;

  return (
    <QueryBoundary
      isPending={gallery.isPending}
      error={gallery.error}
      onRetry={() => void gallery.refetch()}
    >
      {gallery.images.length === 0 ? (
        <p className="muted">
          {source === "upload" ? "No uploaded pictures yet." : "No generated images yet."}
        </p>
      ) : (
        <ul className="picker-grid">
          {gallery.images.map((image, index) => {
            const position = selectedIds.indexOf(image.id) + 1;
            const name = image.promptSummary || `Picture ${index + 1}`;
            return (
              <li key={image.id}>
                <button
                  type="button"
                  className="picker-tile"
                  aria-pressed={position > 0}
                  aria-label={name}
                  disabled={full && position === 0}
                  onClick={() => onToggle(image.id)}
                >
                  <img src={comfyApi.thumbUrl(image.id)} alt="" loading="lazy" />
                  {position > 0 ? <span className="picker-badge">{position}</span> : null}
                </button>
                {source === "upload" ? (
                  <ConfirmButton
                    className="picker-delete"
                    label={`Delete upload ${name}`}
                    onConfirm={() => {
                      onDeleted(image.id);
                      void remove(image);
                    }}
                  >
                    <Icon name="trash" size={14} />
                  </ConfirmButton>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {gallery.hasNextPage ? (
        <button
          type="button"
          className="btn btn-small"
          disabled={gallery.isFetchingNextPage}
          onClick={() => void gallery.fetchNextPage()}
        >
          Load more
        </button>
      ) : null}
    </QueryBoundary>
  );
}
