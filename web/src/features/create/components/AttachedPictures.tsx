import { comfyApi } from "../../../api/comfyApi";
import { Icon } from "../../../components/Icon";

interface AttachedPicturesProps {
  attachedIds: string[];
  onAttachedIdsChange: (ids: string[]) => void;
}

/** The pictures attached to the next Create, each removable. */
export function AttachedPictures({ attachedIds, onAttachedIdsChange }: AttachedPicturesProps) {
  if (attachedIds.length === 0) return null;
  return (
    <ul className="thumbs" aria-label="Attached pictures">
      {attachedIds.map((imageId, index) => (
        <li key={imageId} className="thumb">
          <img
            src={comfyApi.thumbUrl(imageId)}
            alt={`Attachment ${index + 1}`}
            width={72}
            height={72}
          />
          <button
            type="button"
            aria-label={`Remove attached picture ${index + 1}`}
            onClick={() => onAttachedIdsChange(attachedIds.filter((id) => id !== imageId))}
          >
            <Icon name="close" size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
}
