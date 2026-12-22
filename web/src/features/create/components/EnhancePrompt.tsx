import type { WorkflowKind } from "@comfy/shared";
import { useId } from "react";
import { Icon } from "../../../components/Icon";
import type { FormValues } from "../formValues";
import { useEnhancePrompt } from "../hooks/useEnhancePrompt";

/** The longest prompt the server will rewrite. */
const MAX_ENHANCE_LENGTH = 4000;

interface EnhancePromptProps {
  prompt: string;
  workflowKind: WorkflowKind;
  /** The workflow and settings the prompt is for, so the rewrite can suit them. */
  workflowId: string;
  values: FormValues;
  /** Puts the accepted suggestion in the prompt box. Never called without the person choosing it. */
  onAcceptSuggestion: (prompt: string) => void;
}

/** Asks the server's language model for a richer prompt, shown as a suggestion to take or leave. */
export function EnhancePrompt({
  prompt,
  workflowKind,
  workflowId,
  values,
  onAcceptSuggestion,
}: EnhancePromptProps) {
  const headingId = useId();
  const enhance = useEnhancePrompt();
  const text = prompt.trim();
  const blocker = !text
    ? "Type a prompt first."
    : text.length > MAX_ENHANCE_LENGTH
      ? "Too long to enhance (4,000 characters at most)."
      : undefined;
  // The server says false when it left the prompt as it was; there is nothing to take then.
  const unchanged = !enhance.isPending && enhance.data?.changed === false;
  const suggestion = enhance.isPending || unchanged ? undefined : enhance.data?.prompt;

  return (
    <section className="field" aria-labelledby={headingId}>
      <h3 className="field-label" id={headingId}>
        Enhance
      </h3>
      <p className="field-hint">
        {blocker ?? "Rewrite your prompt with more detail; you decide whether to use it."}
      </p>
      <div className="row">
        <button
          type="button"
          className="btn"
          disabled={Boolean(blocker) || enhance.isPending}
          onClick={() =>
            enhance.mutate({
              prompt: text,
              workflowKind,
              workflowId,
              ...(Object.keys(values).length > 0 ? { values } : {}),
            })
          }
        >
          <Icon name="create" size={18} />
          {enhance.isPending ? "Rewriting…" : suggestion ? "Try again" : "Enhance prompt"}
        </button>
      </div>
      <div aria-live="polite">
        {enhance.isPending ? <p className="field-hint">Rewriting your prompt…</p> : null}
        {enhance.isError ? <p className="field-hint field-error">{enhance.error.message}</p> : null}
        {unchanged ? <p className="field-hint">Already detailed, left as it was.</p> : null}
        {suggestion ? (
          <div className="stack">
            <p className="suggestion">{suggestion}</p>
            <div className="row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onAcceptSuggestion(suggestion)}
              >
                Use this
              </button>
              <button type="button" className="btn" onClick={() => enhance.reset()}>
                Discard
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
