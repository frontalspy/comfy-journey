import type { PublicParam } from "@comfy/shared";
import { useId, useState } from "react";
import { comfyApi } from "../../../../api/comfyApi";
import { Icon } from "../../../../components/Icon";
import { useToast } from "../../../../components/Toasts";

interface AudioParamProps {
  param: Extract<PublicParam, { type: "audio" }>;
  value: unknown;
  onChange: (value: unknown) => void;
}

/** An optional voice clip: uploaded here (or taken from a result), then referenced by id. */
export function AudioParam({ param, value, onChange }: AudioParamProps) {
  const id = useId();
  const { notify } = useToast();
  const [uploading, setUploading] = useState(false);
  const clipId = typeof value === "string" ? value : null;

  async function upload(file: File | undefined): Promise<void> {
    if (!file) return;
    setUploading(true);
    try {
      onChange((await comfyApi.uploadImage(file)).id);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Upload failed.", "error");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="field">
      <span className="field-label" id={`${id}-label`}>
        {param.label}
      </span>
      {clipId ? (
        <div className="row">
          {/* biome-ignore lint/a11y/useMediaCaption: a voice reference has no transcript. */}
          <audio
            className="voice-player"
            src={comfyApi.fileUrl(clipId)}
            aria-labelledby={`${id}-label`}
            controls
            preload="none"
          />
          <button
            type="button"
            className="icon-btn"
            aria-label="Remove voice clip"
            onClick={() => onChange(null)}
          >
            <Icon name="close" />
          </button>
        </div>
      ) : null}
      <label className="btn" style={{ alignSelf: "flex-start" }}>
        <Icon name="upload" size={18} />{" "}
        {uploading ? "Uploading…" : clipId ? "Replace" : "Add voice clip"}
        <input
          className="sr-only"
          type="file"
          accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a"
          disabled={uploading}
          onChange={(event) => {
            void upload(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      {param.description ? <p className="field-hint">{param.description}</p> : null}
    </div>
  );
}
