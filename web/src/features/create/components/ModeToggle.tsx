import { Icon } from "../../../components/Icon";
import type { MediaMode } from "../mediaMode";

interface ModeToggleProps {
  mode: MediaMode;
  onModeChange: (mode: MediaMode) => void;
  /** Whether the prompt has text; the switch also shows while the box has focus. */
  hasText: boolean;
}

/** An Images / Videos switch for inside the prompt box. */
export function ModeToggle({ mode, onModeChange, hasText }: ModeToggleProps) {
  const video = mode === "video";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={video}
      aria-label="Make videos"
      title={video ? "Making videos" : "Making images"}
      className="mode-toggle"
      data-has-text={hasText}
      // Keep the cursor in the prompt box: the switch only shows while the box has focus or text.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onModeChange(video ? "image" : "video")}
    >
      <span className="mode-toggle-track" aria-hidden="true">
        <Icon name="image" size={14} />
        <Icon name="video" size={14} />
        <span className="mode-toggle-thumb" />
      </span>
    </button>
  );
}
