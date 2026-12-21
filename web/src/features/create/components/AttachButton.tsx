import { useState } from "react";
import { comfyApi } from "../../../api/comfyApi";
import { Icon } from "../../../components/Icon";
import { useToast } from "../../../components/Toasts";
import { MAX_ATTACHMENTS } from "../attachments";

interface AttachButtonProps {
  attachedIds: string[];
  onAttachedIdsChange: (ids: string[]) => void;
  /** When set, attaching is off and this is why (shown as the tooltip). */
  blockedReason?: string;
}

/** Adds reference pictures from the prompt bar; Auto picks a workflow that can use them. */
export function AttachButton({
  attachedIds,
  onAttachedIdsChange,
  blockedReason,
}: AttachButtonProps) {
  const { notify } = useToast();
  const [uploading, setUploading] = useState(false);
  const full = attachedIds.length >= MAX_ATTACHMENTS;

  async function upload(files: FileList | null): Promise<void> {
    if (!files?.length) return;
    setUploading(true);
    try {
      const added: string[] = [];
      for (const file of Array.from(files).slice(0, MAX_ATTACHMENTS - attachedIds.length)) {
        added.push((await comfyApi.uploadImage(file)).id);
      }
      onAttachedIdsChange([...attachedIds, ...added]);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Upload failed.", "error");
    } finally {
      setUploading(false);
    }
  }

  return (
    <label
      className="icon-btn"
      title={
        blockedReason ??
        (full ? "That is the most pictures you can attach" : "Attach reference pictures")
      }
      aria-disabled={blockedReason ? true : undefined}
    >
      <Icon name="upload" />
      <span className="sr-only">
        {uploading ? "Uploading pictures" : "Attach reference pictures"}
      </span>
      <input
        className="sr-only"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        disabled={uploading || full || Boolean(blockedReason)}
        onChange={(event) => {
          void upload(event.target.files);
          event.target.value = "";
        }}
      />
    </label>
  );
}
