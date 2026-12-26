import type { RecurrenceRule, TaskCategory, TaskPriority, TaskStatus } from '../types/nestly';

export function getTimeGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getTodayYmd(timezone?: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`;
  }
}

export function formatDueDate(dueDate: string | null, timezone?: string): string {
  if (!dueDate) return 'No date';
  const today = getTodayYmd(timezone);
  const todayDate = new Date(`${today}T00:00:00Z`);
  const targetDate = new Date(`${dueDate}T00:00:00Z`);
  const diffDays = Math.round((targetDate.getTime() - todayDate.getTime()) / 86_400_000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays === -1) return 'Yesterday';

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(targetDate);
}

export function formatDueTime(dueTime: string | null, timeLabel?: string | null): string {
  if (!dueTime) return timeLabel || '';
  const [hStr, mStr] = dueTime.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return dueTime;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatRelativeTime(iso: string): string {
  const ms = Date.now() - Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(iso));
}

export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export const STATUS_META: Record<
  TaskStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  pending: {
    label: 'Pending',
    badgeClass: 'bg-[#F2D58A]/45 text-[#5D4712] border-[#E8C872]',
    dotClass: 'bg-[#C4962C]',
  },
  accepted: {
    label: 'Accepted',
    badgeClass: 'bg-[#A8BFA8]/30 text-[#244C3A] border-[#A8BFA8]',
    dotClass: 'bg-[#244C3A]',
  },
  in_progress: {
    label: 'In Progress',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    dotClass: 'bg-sky-600',
  },
  completed: {
    label: 'Completed',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-600',
  },
  overdue: {
    label: 'Overdue',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    dotClass: 'bg-rose-600',
  },
  rescheduled: {
    label: 'Rescheduled',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-600',
  },
};

export const PRIORITY_META: Record<TaskPriority, { label: string; className: string }> = {
  low: { label: 'Low', className: 'text-[#616961] bg-[#ECEEE8]' },
  medium: { label: 'Medium', className: 'text-[#244C3A] bg-[#E8EFE8]' },
  high: { label: 'High', className: 'text-amber-900 bg-[#F2D58A]/55' },
  urgent: { label: 'Urgent', className: 'text-rose-800 bg-rose-100' },
};

export const CATEGORY_LABELS: Record<TaskCategory, string> = {
  bills: 'Bills',
  groceries: 'Groceries',
  medicine: 'Medicine',
  appointments: 'Appointments',
  travel: 'Travel',
  household: 'Household',
  general: 'General',
};

export function formatRecurrence(rule: RecurrenceRule): string | null {
  if (!rule || rule.frequency === 'none') return null;
  if (rule.frequency === 'daily') return 'Every day';
  if (rule.frequency === 'weekly') {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    if (typeof rule.dayOfWeek === 'number') {
      return `Every ${days[rule.dayOfWeek]}`;
    }
    return 'Weekly';
  }
  if (rule.frequency === 'monthly') return 'Every month';
  return rule.customLabel || `Every ${rule.interval || 1} days`;
}
