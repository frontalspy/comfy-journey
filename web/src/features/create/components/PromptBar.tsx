import { type FormEvent, type KeyboardEvent, type ReactNode, useId, useState } from "react";
import { Icon } from "../../../components/Icon";
import type { MediaMode } from "../mediaMode";
import { AttachButton } from "./AttachButton";
import { ModeToggle } from "./ModeToggle";
import { PicturePicker } from "./PicturePicker";
import { SortableThumbs } from "./SortableThumbs";

interface PromptBarProps {
  prompt: string;
  placeholder: string;
  onPromptChange: (prompt: string) => void;
  onSubmit: () => void;
  onOpenSettings: () => void;
  onOpenPrompts: () => void;
  /** Why creating is not possible right now, shown as the button's tooltip. */
  blocker: string | undefined;
  submitting: boolean;
  /** One line under the bar, e.g. "Krea 2 Turbo · 1024 × 1024". */
  summary: string;
  /** Shown under the summary, e.g. a LoRA added by a trigger word. */
  notice?: ReactNode;
  /** Reference pictures attached to the next Create, as stored image ids. */
  attachedIds: string[];
  onAttachedIdsChange: (ids: string[]) => void;
  /** The Images / Videos switch inside the box; left out when only one kind is installed. */
  mode?: MediaMode;
  onModeChange?: (mode: MediaMode) => void;
  /** When set, attaching pictures is off and this says why (Quick draft takes text only). */
  attachBlockedReason?: string;
}

export function PromptBar({
  prompt,
  placeholder,
  onPromptChange,
  onSubmit,
  onOpenSettings,
  onOpenPrompts,
  blocker,
  submitting,
  summary,
  notice,
  attachedIds,
  onAttachedIdsChange,
  mode,
  onModeChange,
  attachBlockedReason,
}: PromptBarProps) {
  const hintId = useId();
  const [pickerOpen, setPickerOpen] = useState(false);
  // With a mouse, Enter sends; on touch it types a newline and the Create button sends.
  const enterSends = window.matchMedia("(pointer: fine)").matches;

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    if (!blocker && !submitting) onSubmit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (!enterSends) return;
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!blocker && !submitting) onSubmit();
  }

  return (
    <div className="prompt-bar-wrap">
      <form className="prompt-bar" onSubmit={handleSubmit} aria-label="Create">
        <label className="sr-only" htmlFor="prompt-input">
          Prompt
        </label>
        <textarea
          id="prompt-input"
          rows={1}
          value={prompt}
          placeholder={placeholder}
          aria-describedby={hintId}
          enterKeyHint={enterSends ? "send" : "enter"}
          onChange={(event) => onPromptChange(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        {mode && onModeChange ? <ModeToggle mode={mode} onModeChange={onModeChange} /> : null}
        {prompt !== "" ? (
          <button
            type="button"
            className="icon-btn prompt-clear"
            aria-label="Clear prompt"
            title="Clear prompt"
            onClick={() => {
              onPromptChange("");
              document.getElementById("prompt-input")?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        ) : null}
        <AttachButton onClick={() => setPickerOpen(true)} blockedReason={attachBlockedReason} />
        <button
          type="button"
          className="icon-btn"
          aria-label="Prompts & presets"
          title="Prompts & presets"
          onClick={onOpenPrompts}
        >
          <Icon name="bookmark" />
        </button>
        <button type="button" className="icon-btn" aria-label="Settings" onClick={onOpenSettings}>
          <Icon name="sliders" />
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={Boolean(blocker) || submitting}
          title={blocker}
        >
          <Icon name="create" size={18} /> Create
        </button>
      </form>
      <PicturePicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        attachedIds={attachedIds}
        onAttachedIdsChange={onAttachedIdsChange}
      />
      {attachedIds.length > 0 ? (
        <SortableThumbs
          aria-label="Attached pictures"
          ids={attachedIds}
          onIdsChange={onAttachedIdsChange}
          itemName="Attachment"
          removeLabel={(position) => `Remove attached picture ${position}`}
        />
      ) : null}
      <p className="prompt-hint muted" id={hintId}>
        {summary}
      </p>
      {notice}
    </div>
  );
}
