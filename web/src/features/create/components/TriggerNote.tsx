interface TriggerNoteProps {
  added: { id: string; label: string }[];
  onUndo: () => void;
}

/** "Added X (trigger word) · Undo", in a live region that stays mounted so readers announce it. */
export function TriggerNote({ added, onUndo }: TriggerNoteProps) {
  return (
    <div className="prompt-hint trigger-note" role="status">
      {added.length > 0 ? (
        <>
          <span>
            Added {added.map((entry) => entry.label).join(", ")} (trigger word
            {added.length > 1 ? "s" : ""})
          </span>
          <button type="button" className="btn btn-small" onClick={onUndo}>
            Undo
          </button>
        </>
      ) : null}
    </div>
  );
}
