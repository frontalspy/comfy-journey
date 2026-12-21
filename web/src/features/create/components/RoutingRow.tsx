import type { CSSProperties } from "react";
import { ProgressRing } from "./ProgressRing";

interface RoutingRowProps {
  prompt: string;
  /** Width over height of the tile, so the row is about the size the result will be. */
  ratio: number;
}

/**
 * Stands in for a run while the router picks its workflow, so pressing Create answers at once. It
 * is not a job: it goes away when the real run (or an error) takes its place.
 */
export function RoutingRow({ prompt, ratio }: RoutingRowProps) {
  return (
    <li className="job-row">
      <div className="job-head">
        <p className="job-prompt">{prompt}</p>
      </div>
      <p className="sr-only" role="status">
        Choosing the best workflow
      </p>
      <ul className="tile-grid" data-count="1">
        <li className="tile tile-pending" style={{ "--ratio": ratio } as CSSProperties}>
          <div style={{ textAlign: "center" }}>
            <ProgressRing progress={null} />
            <p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>
              Getting ready
            </p>
          </div>
        </li>
      </ul>
    </li>
  );
}
