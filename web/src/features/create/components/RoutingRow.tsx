import type { CSSProperties } from "react";
import type { RoutingState } from "../hooks/CreateFormProvider";
import { ProgressRing } from "./ProgressRing";

/**
 * Stands in for a run while the router picks its workflow, so pressing Create answers at once. It
 * has as many tiles, of the same shape, as the run will make. It is not a job: it goes away when
 * the real run (or an error) takes its place.
 */
export function RoutingRow({ prompt, count, ratio }: RoutingState) {
  const tiles = Math.max(1, count);
  return (
    <li className="job-row">
      <div className="job-head">
        <p className="job-prompt">{prompt}</p>
      </div>
      <p className="sr-only" role="status">
        Choosing the best workflow
      </p>
      <ul className="tile-grid" data-count={tiles > 4 ? "many" : String(tiles)}>
        {Array.from({ length: tiles }, (_, slot) => (
          <li
            // The tiles are interchangeable placeholders, so their position is their identity.
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no other identity.
            key={slot}
            className="tile tile-pending"
            style={{ "--ratio": ratio } as CSSProperties}
          >
            <div style={{ textAlign: "center" }}>
              <ProgressRing progress={null} />
              <p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>
                Getting ready
              </p>
            </div>
          </li>
        ))}
      </ul>
    </li>
  );
}
