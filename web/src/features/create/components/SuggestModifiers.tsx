import { Icon } from "../../../components/Icon";
import { useSuggestModifiers } from "../hooks/useSuggestModifiers";
import { type ChosenModifier, chosenModifiers, type ModifiersDefinition } from "../triggerWords";

/** The longest prompt the server will look at. */
const MAX_PROMPT_LENGTH = 4000;

interface SuggestModifiersProps {
  /** Whether the server has a language model (`promptEnhance`). */
  available: boolean;
  prompt: string;
  workflowId: string;
  /** The menu as this person sees it; suggestions outside it are ignored. */
  param: ModifiersDefinition;
  value: unknown;
  onChange: (value: ChosenModifier[]) => void;
}

/** "Suggest LoRAs": the model's picks as chips; nothing is added until the person taps one. */
export function SuggestModifiers({
  available,
  prompt,
  workflowId,
  param,
  value,
  onChange,
}: SuggestModifiersProps) {
  const suggest = useSuggestModifiers();
  const text = prompt.trim();
  if (!available || !text || text.length > MAX_PROMPT_LENGTH) return null;

  const chosen = chosenModifiers(value);
  const full = chosen.length >= param.maxCount;
  const suggested = suggest.isPending
    ? []
    : param.choices.filter((choice) => suggest.data?.ids.includes(choice.value));
  const offered = suggested.filter((choice) => !chosen.some((entry) => entry.id === choice.value));

  return (
    <div className="field">
      <div className="row">
        <button
          type="button"
          className="btn"
          disabled={suggest.isPending}
          onClick={() => suggest.mutate({ prompt: text, workflowId })}
        >
          <Icon name="create" size={18} />
          {suggest.isPending ? "Suggesting…" : "Suggest LoRAs"}
        </button>
      </div>
      <div aria-live="polite">
        {suggest.isPending ? <p className="field-hint">Looking for LoRAs that fit…</p> : null}
        {suggest.isError ? <p className="field-hint field-error">{suggest.error.message}</p> : null}
        {suggest.isSuccess && suggested.length === 0 ? (
          <p className="field-hint">No LoRAs fit this prompt.</p>
        ) : null}
        {suggest.isSuccess && suggested.length > 0 && offered.length === 0 ? (
          <p className="field-hint">The suggested LoRAs are already on.</p>
        ) : null}
        {offered.length > 0 ? (
          <>
            <p className="field-hint">
              {full ? `Remove one to add another (${param.maxCount} at most).` : "Tap to add:"}
            </p>
            <fieldset className="chips" aria-label="Suggested LoRAs">
              {offered.map((choice) => (
                <button
                  key={choice.value}
                  type="button"
                  className="chip"
                  disabled={full}
                  onClick={() =>
                    onChange([...chosen, { id: choice.value, strength: param.strength.default }])
                  }
                >
                  <Icon name="plus" size={14} /> {choice.label}
                </button>
              ))}
            </fieldset>
          </>
        ) : null}
      </div>
    </div>
  );
}
