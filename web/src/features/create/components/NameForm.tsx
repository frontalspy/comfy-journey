import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { cleanName, MAX_NAME_LENGTH } from "../promptLibrary";

interface NameFormProps {
  inputLabel: string;
  submitLabel: string;
  initialName?: string;
  /** One line under the field: what will be saved, or why nothing can be. */
  hint?: string;
  disabled?: boolean;
  /** Saves the trimmed name; returns a message to show when it could not. */
  onSubmitName: (name: string) => string | undefined;
  /** Shown as a Cancel button (renaming); focus moves into the field on mount. */
  onCancel?: () => void;
}

/** A short name and a button: "save as" and "rename" in the prompts sheet. */
export function NameForm({
  inputLabel,
  submitLabel,
  initialName = "",
  hint,
  disabled = false,
  onSubmitName,
  onCancel,
}: NameFormProps) {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | undefined>();
  const clean = cleanName(name);
  const renaming = onCancel !== undefined;

  useEffect(() => {
    if (renaming) inputRef.current?.select();
  }, [renaming]);

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    if (!clean || disabled) return;
    const problem = onSubmitName(clean);
    setError(problem);
    if (!problem) setName("");
  }

  return (
    <form className="field" onSubmit={handleSubmit}>
      <label className="field-label" htmlFor={inputId}>
        {inputLabel}
      </label>
      <div className="row name-row">
        <input
          ref={inputRef}
          id={inputId}
          className="input"
          value={name}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
          disabled={disabled}
          aria-describedby={hint ? hintId : undefined}
          aria-invalid={error ? true : undefined}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="btn" disabled={disabled || !clean}>
          {submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
      {hint ? (
        <p className="field-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="field-hint field-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
