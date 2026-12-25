import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { comfyApi } from "../../../api/comfyApi";
import { Icon } from "../../../components/Icon";
import { ModalDialog } from "../../../components/ModalDialog";
import { useToast } from "../../../components/Toasts";
import { MAX_ATTACHMENTS } from "../attachments";
import { PickerGrid } from "./PickerGrid";

interface PicturePickerProps {
  open: boolean;
  onClose: () => void;
  attachedIds: string[];
  onAttachedIdsChange: (ids: string[]) => void;
}

/** Chooses reference pictures: new uploads, earlier uploads or generated images. */
export function PicturePicker({ open, onClose, ...props }: PicturePickerProps) {
  return (
    <ModalDialog open={open} onClose={onClose} label="Reference pictures" className="sheet">
      {open ? <PickerBody onClose={onClose} {...props} /> : null}
    </ModalDialog>
  );
}

const SOURCES = [
  { source: "upload", label: "Uploads" },
  { source: "generated", label: "Generated" },
] as const;

/** Mounted only while open, so the selection starts from what is attached each time. */
function PickerBody({
  onClose,
  attachedIds,
  onAttachedIdsChange,
}: Omit<PicturePickerProps, "open">) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [selectedIds, setSelectedIds] = useState(attachedIds);
  const [source, setSource] = useState<"upload" | "generated">("upload");
  const [uploading, setUploading] = useState(false);
  const full = selectedIds.length >= MAX_ATTACHMENTS;

  function toggle(id: string): void {
    setSelectedIds((current) => {
      if (current.includes(id)) return current.filter((other) => other !== id);
      return current.length < MAX_ATTACHMENTS ? [...current, id] : current;
    });
  }

  /** A deleted picture leaves the selection and the prompt bar at once. */
  function forget(id: string): void {
    setSelectedIds((current) => current.filter((other) => other !== id));
    if (attachedIds.includes(id)) onAttachedIdsChange(attachedIds.filter((other) => other !== id));
  }

  async function upload(files: FileList | null): Promise<void> {
    if (!files?.length) return;
    const room = MAX_ATTACHMENTS - selectedIds.length;
    if (files.length > room) notify(`Only ${room} more can be added.`, "error");
    setUploading(true);
    setSource("upload");
    try {
      for (const file of Array.from(files).slice(0, room)) {
        const { id } = await comfyApi.uploadImage(file);
        setSelectedIds((current) => [...current, id].slice(0, MAX_ATTACHMENTS));
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : "Upload failed.", "error");
    } finally {
      setUploading(false);
      await queryClient.invalidateQueries({ queryKey: ["images"] });
    }
  }

  return (
    <>
      <div className="sheet-head">
        <h2>Reference pictures</h2>
        <button type="button" className="icon-btn" aria-label="Close pictures" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="sheet-body">
        <label className="btn" aria-disabled={full || uploading ? true : undefined}>
          <Icon name="upload" size={18} /> {uploading ? "Uploading…" : "Upload pictures"}
          <input
            className="sr-only"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            disabled={full || uploading}
            onChange={(event) => {
              void upload(event.target.files);
              event.target.value = "";
            }}
          />
        </label>
        <fieldset className="picker-sources">
          <legend className="sr-only">Show</legend>
          {SOURCES.map((option) => (
            <button
              key={option.source}
              type="button"
              className={source === option.source ? "btn btn-small btn-primary" : "btn btn-small"}
              aria-pressed={source === option.source}
              onClick={() => setSource(option.source)}
            >
              {option.label}
            </button>
          ))}
        </fieldset>
        <PickerGrid
          key={source}
          source={source}
          selectedIds={selectedIds}
          onToggle={toggle}
          onDeleted={forget}
        />
      </div>
      <div className="picker-foot">
        <span role="status">
          {selectedIds.length} of {MAX_ATTACHMENTS} selected
        </span>
        <button
          type="button"
          className="btn btn-primary"
          disabled={uploading}
          onClick={() => {
            onAttachedIdsChange(selectedIds);
            onClose();
          }}
        >
          Done
        </button>
      </div>
    </>
  );
}
