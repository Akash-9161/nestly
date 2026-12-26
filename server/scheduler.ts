import crypto from 'node:crypto';
import type { NestlyDatabase } from './db.ts';
import type { RealtimeHub } from './sse.ts';
import type { NotificationRecord, TaskRecord } from './types.ts';

/**
 * Converts a local calendar date (YYYY-MM-DD) and optional HH:mm time in a given
 * IANA timezone into a UTC epoch timestamp in milliseconds.
 */
export function resolveDueTimestampMs(
  dueDate: string | null,
  dueTime: string | null,
  timezone: string,
): number | null {
  if (!dueDate) return null;
  const [y, m, d] = dueDate.split('-').map(Number);
  const [hh, mm] = (dueTime || '23:59').split(':').map(Number);
  if (!y || !m || !d) return null;

  const utcGuess = Date.UTC(y, m - 1, d, hh, mm, 0);
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = fmt.formatToParts(new Date(utcGuess));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const tzAsUtc = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour') === 24 ? 0 : get('hour'),
      get('minute'),
      get('second'),
    );
    const offsetMs = tzAsUtc - utcGuess;
    return utcGuess - offsetMs;
  } catch {
    return utcGuess;
  }
}

export class ReminderScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private db: NestlyDatabase;
  private hub: RealtimeHub;

  constructor(db: NestlyDatabase, hub: RealtimeHub) {
    this.db = db;
    this.hub = hub;
  }

  start(intervalMs = 15_000): void {
    if (this.timer) return;
    void this.runCycle().catch((err) => console.error('[Nestly Scheduler]', err));
    this.timer = setInterval(() => {
      void this.runCycle().catch((err) => console.error('[Nestly Scheduler]', err));
    }, intervalMs);
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runCycle(nowMs = Date.now()): Promise<{ remindersSent: number; markedOverdue: number }> {
    const activeTasks = await this.db.getAllActiveTasks();
    let remindersSent = 0;
    let markedOverdue = 0;

    for (const task of activeTasks) {
      const assignee = await this.db.getUserById(task.assignedTo);
      if (!assignee) continue;

      const dueMs = resolveDueTimestampMs(task.dueDate, task.dueTime, assignee.timezone);
      if (dueMs === null) continue;

      const prefs = assignee.reminderPreferences;
      const leadMs = Math.max(5, prefs.leadMinutes || 30) * 60_000;

      // 1. Pre-deadline reminder
      if (prefs.enabled && nowMs >= dueMs - leadMs && nowMs < dueMs) {
        const dedupeKey = `reminder:${task.taskId}:${task.dueDate}:${task.dueTime ?? 'eod'}:${prefs.leadMinutes}`;
        const notif: NotificationRecord = {
          notificationId: `notif_${crypto.randomUUID()}`,
          userId: assignee.userId,
          householdId: task.householdId,
          taskId: task.taskId,
          type: 'reminder_due',
          title: 'Upcoming reminder',
          message: `"${task.title}" is due ${task.dueTime ? `at ${task.dueTime}` : 'today'}.`,
          read: false,
          scheduledAt: new Date(dueMs - leadMs).toISOString(),
          sentAt: new Date(nowMs).toISOString(),
          dedupeKey,
        };
        if (await this.db.addNotification(notif)) {
          remindersSent++;
          await this.db.addActivity({
            activityId: `act_${crypto.randomUUID()}`,
            householdId: task.householdId,
            userId: assignee.userId,
            taskId: task.taskId,
            action: `Reminder sent to ${assignee.name} for "${task.title}"`,
            timestamp: new Date(nowMs).toISOString(),
          });
          this.hub.broadcastHousehold(task.householdId, 'sync', {
            reason: 'reminder_sent',
            taskId: task.taskId,
          });
        }
      }

      // 2. Overdue detection & notification
      if (nowMs > dueMs && task.status !== 'overdue') {
        const updated: TaskRecord | null = await this.db.updateTask(task.taskId, {
          status: 'overdue',
          updatedAt: new Date(nowMs).toISOString(),
        });
        if (updated) {
          markedOverdue++;
          await this.db.addActivity({
            activityId: `act_${crypto.randomUUID()}`,
            householdId: task.householdId,
            userId: assignee.userId,
            taskId: task.taskId,
            action: `"${task.title}" became overdue`,
            timestamp: new Date(nowMs).toISOString(),
          });
          if (prefs.enabled && prefs.notifyOnOverdue) {
            const dedupeKey = `overdue:${task.taskId}:${task.dueDate}:${task.dueTime ?? 'eod'}`;
            const notif: NotificationRecord = {
              notificationId: `notif_${crypto.randomUUID()}`,
              userId: assignee.userId,
              householdId: task.householdId,
              taskId: task.taskId,
              type: 'task_overdue',
              title: 'Task overdue',
              message: `"${task.title}" is past its scheduled deadline.`,
              read: false,
              scheduledAt: new Date(dueMs).toISOString(),
              sentAt: new Date(nowMs).toISOString(),
              dedupeKey,
            };
            await this.db.addNotification(notif);
          }
          this.hub.broadcastHousehold(task.householdId, 'sync', {
            reason: 'task_overdue',
            taskId: task.taskId,
          });
        }
      }
    }

    return { remindersSent, markedOverdue };
  }
}
