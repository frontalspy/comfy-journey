import { useStoredList } from "../hooks/useStoredList";
import {
  newId,
  parseSaved,
  removeNamed,
  renameNamed,
  SAVED_CAP,
  SAVED_KEY,
  saveNamed,
} from "../promptLibrary";
import { NamedItem } from "./NamedItem";
import { NameForm } from "./NameForm";

interface SavedPromptsProps {
  /** The text in the prompt box now. */
  prompt: string;
  onUsePrompt: (prompt: string) => void;
}

/** Prompts kept under a short name: save the current one, tap to reuse, rename or delete. */
export function SavedPrompts({ prompt, onUsePrompt }: SavedPromptsProps) {
  const saved = useStoredList(SAVED_KEY, parseSaved);
  const text = prompt.trim();

  function save(name: string): string | undefined {
    const entry = { id: newId(), name, prompt: text };
    if (saved.update((list) => saveNamed(list, entry, SAVED_CAP))) return undefined;
    return `You have ${SAVED_CAP} saved prompts. Delete one first.`;
  }

  return (
    <>
      <NameForm
        inputLabel="Save the current prompt as"
        submitLabel="Save"
        disabled={!text}
        hint={text ? "Saving under an existing name replaces it." : "Type a prompt first."}
        onSubmitName={save}
      />
      {saved.items.length === 0 ? (
        <p className="field-hint">No saved prompts yet. Name one above to keep it.</p>
      ) : (
        <ul className="list" aria-label="Saved prompts">
          {saved.items.map((item) => (
            <NamedItem
              key={item.id}
              name={item.name}
              detail={item.prompt}
              onUse={() => onUsePrompt(item.prompt)}
              onRename={(name) => {
                saved.update((list) => renameNamed(list, item.id, name));
                return undefined;
              }}
              onDelete={() => saved.update((list) => removeNamed(list, item.id))}
            />
          ))}
        </ul>
      )}
    </>
  );
}
