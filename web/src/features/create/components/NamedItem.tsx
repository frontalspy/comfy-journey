import { useState } from "react";
import { ConfirmButton } from "../../../components/ConfirmButton";
import { NameForm } from "./NameForm";

interface NamedItemProps {
  name: string;
  /** The line under the name: the prompt, or the preset's workflow. */
  detail: string;
  /** Why it cannot be used right now; shown instead of the detail, and the item is disabled. */
  blocker?: string;
  onUse: () => void;
  /** Saves a new name; returns a message to show when it could not. */
  onRename: (name: string) => string | undefined;
  onDelete: () => void;
}

/** A saved prompt or style preset: tap to use, rename in place, delete with confirmation. */
export function NamedItem({ name, detail, blocker, onUse, onRename, onDelete }: NamedItemProps) {
  const [renaming, setRenaming] = useState(false);

  if (renaming) {
    return (
      <li className="list-item">
        <NameForm
          inputLabel={`New name for “${name}”`}
          submitLabel="Save"
          initialName={name}
          onSubmitName={(next) => {
            const problem = onRename(next);
            if (!problem) setRenaming(false);
            return problem;
          }}
          onCancel={() => setRenaming(false)}
        />
      </li>
    );
  }

  return (
    <li className="list-item prompt-item">
      <button type="button" className="prompt-pick" disabled={Boolean(blocker)} onClick={onUse}>
        <strong>{name}</strong>
        <span className="prompt-text muted">{blocker ? `Unavailable: ${blocker}` : detail}</span>
      </button>
      <div className="row">
        <button
          type="button"
          className="btn"
          aria-label={`Rename “${name}”`}
          onClick={() => setRenaming(true)}
        >
          Rename
        </button>
        <ConfirmButton className="btn btn-danger" label={`Delete “${name}”`} onConfirm={onDelete}>
          Delete
        </ConfirmButton>
      </div>
    </li>
  );
}
