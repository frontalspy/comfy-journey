import { useState } from "react";
import { notificationsEnabled, notificationsSupported, setNotifications } from "./notify";

/** The Settings card that turns job notifications on for this browser. */
export function NotificationSettings() {
  const [enabled, setEnabled] = useState(notificationsEnabled);
  const [problem, setProblem] = useState<string>();
  const supported = notificationsSupported();

  async function toggle(on: boolean): Promise<void> {
    setProblem(undefined);
    try {
      const now = await setNotifications(on);
      setEnabled(now);
      if (on && !now) setProblem("Notifications are blocked. Allow them in your browser.");
    } catch {
      setProblem("Notifications could not be turned on.");
    }
  }

  return (
    <section className="card" aria-labelledby="notifications">
      <h2 id="notifications" style={{ fontSize: 16 }}>
        Notifications
      </h2>
      <label className="switch">
        <span>
          <span className="field-label">Notify me when a generation finishes or fails</span>
          <span className="field-hint" style={{ display: "block" }}>
            {supported
              ? "On this browser, while the app is open in a background tab."
              : "Needs HTTPS (or localhost) and a browser with notification support."}
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          aria-checked={enabled}
          disabled={!supported}
          onChange={(event) => void toggle(event.target.checked)}
        />
      </label>
      {problem ? <p role="alert">{problem}</p> : null}
    </section>
  );
}
