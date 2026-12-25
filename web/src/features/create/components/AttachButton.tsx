import { Icon } from "../../../components/Icon";

interface AttachButtonProps {
  onClick: () => void;
  /** When set, attaching is off and this is why (shown as the tooltip). */
  blockedReason?: string;
}

/** Opens the reference picture picker from the prompt bar. */
export function AttachButton({ onClick, blockedReason }: AttachButtonProps) {
  return (
    <button
      type="button"
      className="icon-btn"
      title={blockedReason ?? "Attach reference pictures"}
      aria-label="Attach reference pictures"
      aria-haspopup="dialog"
      disabled={Boolean(blockedReason)}
      onClick={onClick}
    >
      <Icon name="upload" />
    </button>
  );
}
