import { storage, type IStorage } from "./storage.js";
import { notifications, type NotificationService } from "./notifications.js";
import { reminderIsDue, eventInfo, stageBooking, registrationEventDate } from "./booking-mail.js";
import { christmas } from "./christmas.js";
export { reminderIsDue } from "./booking-mail.js";

export async function notificationPass(source: IStorage, mail: NotificationService, now = new Date()) {
  const started = Date.now();
  const due: { id: string; edition: string; revision: number }[] = [];
  for (const candidate of await source.getRegistrations()) {
    const date = registrationEventDate(candidate);
    if (!date || date <= now) continue;
    const queued = candidate.status === "WAITLISTED" ? candidate.waitlistQueued : candidate.confirmationQueued;
    if (queued && !reminderIsDue(candidate, now)) continue;
    await source.withEditionMutation(candidate.editionId, async tx => {
      const row = await tx.getRegistration(candidate.id);
      if (!row || !(await eventInfo(tx, row)).active) return;
      // Rollout recovery for interrupted signups predating transactional staging.
      if (row.status === "WAITLISTED" && !row.waitlistQueued) {
        await stageBooking(tx, row, "waitlist", {}, now);
        await tx.markWaitlistQueued(row.id);
      } else if (row.status === "CONFIRMED" && !row.confirmationQueued) {
        await stageBooking(tx, row, "confirmation", {}, now);
        await tx.markConfirmationQueued(row.id);
      }
      if (reminderIsDue(row, now)) {
        await stageBooking(tx, row, "reminder", {}, now);
        due.push({ id: row.id, edition: row.editionId, revision: row.scheduleRevision });
      }
    });
  }
  await mail.queuePendingAccountEmails(now);
  const result = await mail.deliver(undefined, new Date(+now + Date.now() - started), started + 240000);
  for (const item of due) {
    if (await mail.reminderComplete(item.id)) await source.withEditionMutation(item.edition, async tx => {
      const row = await tx.getRegistration(item.id);
      if (row && item.revision === row.scheduleRevision) await tx.markReminderSent(item.id);
    });
  }
  await source.expireActivity(now);
  return result;
}

let running: Promise<{ sent: number; failed: number }> | undefined;
export function runNotifications(now = new Date()) {
  return running ??= notificationPass(storage, notifications, now).finally(async () => {
    await christmas.cleanup().catch(() => console.error("[Christmas] Cleanup failed"));
  }).finally(() => { running = undefined });
}
export function startScheduler() {
  const run = () => runNotifications().catch(() => console.error("[Scheduler] Notification run failed"));
  void run();
  const timer = setInterval(run, 5 * 60000);
  timer.unref();
  console.log("[Scheduler] Checking pending mail every five minutes; reminders start at noon Europe/Bucharest.");
}
