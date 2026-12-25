import { type KeyboardEvent, type PointerEvent, useRef } from "react";
import { comfyApi } from "../../../api/comfyApi";
import { Icon } from "../../../components/Icon";

interface SortableThumbsProps {
  ids: string[];
  onIdsChange: (ids: string[]) => void;
  /** What one picture is called, e.g. "Attachment". */
  itemName: string;
  removeLabel: (position: number) => string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}

const ARROW_STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };

/** Picture thumbnails: each removable, reordered by dragging or with the arrow keys. */
export function SortableThumbs({
  ids,
  onIdsChange,
  itemName,
  removeLabel,
  ...labelProps
}: SortableThumbsProps) {
  const draggedId = useRef<string | null>(null);
  const sortable = ids.length > 1;

  function move(id: string, to: number): void {
    const from = ids.indexOf(id);
    if (from < 0 || from === to || to < 0 || to >= ids.length) return;
    const next = ids.filter((other) => other !== id);
    next.splice(to, 0, id);
    onIdsChange(next);
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, id: string): void {
    if (event.button !== 0) return;
    draggedId.current = id;
    // Captured by the list: the dragged item itself is moved in the DOM, which would drop it.
    event.currentTarget.closest("ul")?.setPointerCapture?.(event.pointerId);
  }

  function drag(event: PointerEvent<HTMLUListElement>): void {
    if (draggedId.current === null) return;
    const over = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-position]");
    if (over && event.currentTarget.contains(over)) {
      move(draggedId.current, Number(over.dataset.position));
    }
  }

  function endDrag(): void {
    draggedId.current = null;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: string): void {
    const step = ARROW_STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    move(id, ids.indexOf(id) + step);
  }

  return (
    <ul
      className="thumbs"
      {...labelProps}
      onPointerMove={drag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {ids.map((id, index) => (
        <li key={id} className="thumb" data-position={index}>
          <img
            src={comfyApi.thumbUrl(id)}
            alt={`${itemName} ${index + 1}`}
            width={72}
            height={72}
          />
          {sortable ? (
            <button
              type="button"
              className="thumb-handle"
              aria-label={`Move ${itemName.toLowerCase()} ${index + 1} of ${ids.length}`}
              title="Drag, or use the left and right arrow keys, to reorder"
              onPointerDown={(event) => startDrag(event, id)}
              onKeyDown={(event) => handleKeyDown(event, id)}
            />
          ) : null}
          <button
            type="button"
            className="thumb-remove"
            aria-label={removeLabel(index + 1)}
            onClick={() => onIdsChange(ids.filter((other) => other !== id))}
          >
            <Icon name="close" size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
}
