import { useStoredList } from "../hooks/useStoredList";
import { HISTORY_KEY, parseHistory } from "../promptLibrary";

interface RecentPromptsProps {
  onUsePrompt: (prompt: string) => void;
}

/** The last prompts the server accepted, newest first; tap one to put it back in the box. */
export function RecentPrompts({ onUsePrompt }: RecentPromptsProps) {
  const { items } = useStoredList(HISTORY_KEY, parseHistory);

  if (items.length === 0) {
    return <p className="field-hint">Nothing yet. Prompts you create with will show up here.</p>;
  }
  return (
    <>
      <p className="field-hint">Tap a prompt to put it in the prompt box.</p>
      <ul className="list">
        {items.map((prompt) => (
          <li key={prompt} className="list-item">
            <button type="button" className="prompt-pick" onClick={() => onUsePrompt(prompt)}>
              <span className="prompt-text">{prompt}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
