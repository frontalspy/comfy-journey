import type { PublicParam } from "@comfy/shared";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "../../../../components/Icon";

type ModifierChoice = Extract<PublicParam, { type: "modifiers" }>["choices"][number];

interface ModifierPickerProps {
  /** What is being picked, e.g. "LoRAs": it names the button and the search box. */
  label: string;
  /** The choices not yet chosen. */
  choices: readonly ModifierChoice[];
  onPick: (choiceValue: string) => void;
}

function matches(choice: ModifierChoice, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [choice.label, choice.description ?? "", ...(choice.triggerWords ?? [])];
  return haystack.some((text) => text.toLowerCase().includes(needle));
}

/** An Add button that opens a search box and a short scrolling list, for menus too long for pills. */
export function ModifierPicker({ label, choices, onPick }: ModifierPickerProps) {
  const panelId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const shown = choices.filter((choice) => matches(choice, query));

  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  function close(): void {
    setOpen(false);
    setQuery("");
  }

  return (
    <div className="picker">
      <button
        type="button"
        className="btn btn-small"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="plus" size={14} /> Add {label}
        <span className="muted">{choices.length}</span>
      </button>
      {open ? (
        <div className="picker-panel" id={panelId}>
          <input
            ref={searchRef}
            type="search"
            className="input"
            aria-label={`Search ${label}`}
            placeholder="Search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                close();
              }
            }}
          />
          {shown.length > 0 ? (
            <ul className="picker-list">
              {shown.map((choice) => (
                <li key={choice.value}>
                  <button
                    type="button"
                    className="picker-item"
                    onClick={() => {
                      onPick(choice.value);
                      close();
                    }}
                  >
                    <span>{choice.label}</span>
                    {choice.description ? (
                      <span className="muted picker-desc">{choice.description}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nothing matches.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
