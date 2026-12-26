import crypto from 'node:crypto';
import type {
  RecurrenceFrequency,
  RecurrenceRule,
  SubtaskItem,
  TaskCategory,
  TaskPriority,
  TaskStatus,
} from './types.ts';

const VALID_PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];
const VALID_CATEGORIES: TaskCategory[] = [
  'bills',
  'groceries',
  'medicine',
  'appointments',
  'travel',
  'household',
  'general',
];
const VALID_STATUSES: TaskStatus[] = [
  'pending',
  'accepted',
  'in_progress',
  'completed',
  'overdue',
  'rescheduled',
];
const VALID_FREQUENCIES: RecurrenceFrequency[] = [
  'none',
  'daily',
  'weekly',
  'monthly',
  'custom',
];

export class ValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ValidationError';
    this.status = status;
  }
}

export function assertNonEmptyString(val: unknown, field: string, maxLen = 200): string {
  if (typeof val !== 'string' || !val.trim()) {
    throw new ValidationError(`${field} is required.`);
  }
  const trimmed = val.trim();
  if (trimmed.length > maxLen) {
    throw new ValidationError(`${field} must be ${maxLen} characters or fewer.`);
  }
  return trimmed;
}

export function validateEmail(email: unknown): string {
  const clean = assertNonEmptyString(email, 'Email', 180).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new ValidationError('Please enter a valid email address.');
  }
  return clean;
}

export function validateDateString(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    throw new ValidationError('Due date must be in YYYY-MM-DD format.');
  }
  const parsed = new Date(`${val}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError('Due date is invalid.');
  }
  return val;
}

export function validateTimeString(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(val)) {
    throw new ValidationError('Due time must be in HH:mm (24-hour) format.');
  }
  return val;
}

export function validatePriority(val: unknown): TaskPriority {
  if (val === undefined || val === null || val === '') return 'medium';
  if (typeof val === 'string' && VALID_PRIORITIES.includes(val as TaskPriority)) {
    return val as TaskPriority;
  }
  throw new ValidationError(`Invalid priority. Must be one of: ${VALID_PRIORITIES.join(', ')}`);
}

export function validateCategory(val: unknown): TaskCategory {
  if (val === undefined || val === null || val === '') return 'general';
  if (typeof val === 'string' && VALID_CATEGORIES.includes(val as TaskCategory)) {
    return val as TaskCategory;
  }
  throw new ValidationError(`Invalid category. Must be one of: ${VALID_CATEGORIES.join(', ')}`);
}

export function validateStatus(val: unknown): TaskStatus {
  if (typeof val === 'string' && VALID_STATUSES.includes(val as TaskStatus)) {
    return val as TaskStatus;
  }
  throw new ValidationError(`Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}`);
}

export function validateRecurrence(val: unknown): RecurrenceRule {
  if (!val || typeof val !== 'object') {
    return { frequency: 'none' };
  }
  const obj = val as Record<string, unknown>;
  const freq =
    typeof obj.frequency === 'string' && VALID_FREQUENCIES.includes(obj.frequency as RecurrenceFrequency)
      ? (obj.frequency as RecurrenceFrequency)
      : 'none';
  if (freq === 'none') {
    return { frequency: 'none' };
  }
  const rule: RecurrenceRule = { frequency: freq };
  if (typeof obj.interval === 'number' && obj.interval >= 1 && obj.interval <= 365) {
    rule.interval = Math.floor(obj.interval);
  } else {
    rule.interval = 1;
  }
  if (typeof obj.dayOfWeek === 'number' && obj.dayOfWeek >= 0 && obj.dayOfWeek <= 6) {
    rule.dayOfWeek = Math.floor(obj.dayOfWeek);
  }
  if (typeof obj.dayOfMonth === 'number' && obj.dayOfMonth >= 1 && obj.dayOfMonth <= 31) {
    rule.dayOfMonth = Math.floor(obj.dayOfMonth);
  }
  if (typeof obj.customLabel === 'string' && obj.customLabel.trim()) {
    rule.customLabel = obj.customLabel.trim().slice(0, 80);
  }
  return rule;
}

export function computeNextDueDate(currentDueDate: string | null, rule: RecurrenceRule): string | null {
  if (rule.frequency === 'none') return null;
  const base = currentDueDate ? new Date(`${currentDueDate}T00:00:00Z`) : new Date();
  const interval = Math.max(1, rule.interval ?? 1);
  if (rule.frequency === 'daily') {
    base.setUTCDate(base.getUTCDate() + interval);
  } else if (rule.frequency === 'weekly') {
    base.setUTCDate(base.getUTCDate() + 7 * interval);
  } else if (rule.frequency === 'monthly') {
    const targetDay = rule.dayOfMonth ?? base.getUTCDate();
    base.setUTCMonth(base.getUTCMonth() + interval, 1);
    const daysInMonth = new Date(
      Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0),
    ).getUTCDate();
    base.setUTCDate(Math.min(targetDay, daysInMonth));
  } else if (rule.frequency === 'custom') {
    base.setUTCDate(base.getUTCDate() + interval);
  }
  return base.toISOString().slice(0, 10);
}

export function validateSubtasks(val: unknown): SubtaskItem[] {
  if (!Array.isArray(val)) return [];
  const items: SubtaskItem[] = [];
  for (const raw of val.slice(0, 30)) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 140) : '';
    if (!text) continue;
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 60)
        : `sub_${crypto.randomUUID()}`;
    items.push({ id, text, done: Boolean(obj.done) });
  }
  return items;
}
