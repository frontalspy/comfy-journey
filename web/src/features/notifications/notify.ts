import type { JobEvent } from "@comfy/shared";
import { APP_NAME } from "../../brand";
import { readStored, writeStored } from "../../storage";

const KEY = "comfy.notify";

/** False on plain http (other than localhost) and in browsers without notifications. */
export function notificationsSupported(): boolean {
  return "Notification" in window && "serviceWorker" in navigator;
}

export function notificationsEnabled(): boolean {
  return (
    notificationsSupported() &&
    Notification.permission === "granted" &&
    readStored(KEY, (raw) => raw === true) === true
  );
}

/** Turning on asks the browser for permission; resolves to whether notifications are now on. */
export async function setNotifications(on: boolean): Promise<boolean> {
  const allowed = on && (await Notification.requestPermission()) === "granted";
  if (allowed) await navigator.serviceWorker.register("/sw.js");
  writeStored(KEY, allowed);
  return allowed;
}

/** Tells a person who is looking elsewhere that a job finished or failed. */
export async function notifyJobEvent(event: JobEvent): Promise<void> {
  if (event.type !== "done" && event.type !== "error") return;
  if (!document.hidden || !notificationsEnabled()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  await registration?.showNotification(APP_NAME, {
    body:
      event.type === "done" ? "Your generation is ready." : `Generation failed: ${event.message}`,
    icon: "/favicon.svg",
    // One notification per job, however many tabs are open.
    tag: event.jobId,
  });
}
