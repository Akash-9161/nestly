export type TaskStatus =
  | 'pending'
  | 'accepted'
  | 'in_progress'
  | 'completed'
  | 'overdue'
  | 'rescheduled';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type TaskCategory =
  | 'bills'
  | 'groceries'
  | 'medicine'
  | 'appointments'
  | 'travel'
  | 'household'
  | 'general';

export type RecurrenceFrequency = 'none' | 'daily' | 'weekly' | 'monthly' | 'custom';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval?: number;
  dayOfWeek?: number;
  dayOfMonth?: number;
  customLabel?: string;
}

export interface ReminderPreferences {
  enabled: boolean;
  leadMinutes: number;
  notifyOnAssignment: boolean;
  notifyOnCompletion: boolean;
  notifyOnOverdue: boolean;
  browserPushEnabled: boolean;
}

export interface UserRecord {
  userId: string;
  name: string;
  email: string;
  passwordHash: string;
  profileImage?: string;
  avatarColor?: string;
  householdId: string | null;
  timezone: string;
  onboardingCompleted: boolean;
  reminderPreferences: ReminderPreferences;
  createdAt: string;
}

export type PublicUser = Omit<UserRecord, 'passwordHash'>;

export interface HouseholdRecord {
  householdId: string;
  householdName: string;
  createdBy: string;
  members: string[];
  inviteCode: string;
  groupType: 'couple' | 'family' | 'event';
  createdAt: string;
}

export interface SubtaskItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TaskRecord {
  taskId: string;
  householdId: string;
  title: string;
  description: string;
  assignedTo: string;
  createdBy: string;
  dueDate: string | null;
  dueTime: string | null;
  timeLabel?: string | null;
  priority: TaskPriority;
  category: TaskCategory;
  status: TaskStatus;
  recurrence: RecurrenceRule;
  subtasks: SubtaskItem[];
  sourceMessage?: string;
  lastNudgedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  completedBy?: string | null;
}

export type NotificationType =
  | 'task_assigned'
  | 'task_accepted'
  | 'task_completed'
  | 'task_rescheduled'
  | 'reminder_due'
  | 'task_overdue'
  | 'member_joined';

export interface NotificationRecord {
  notificationId: string;
  userId: string;
  householdId: string;
  taskId: string | null;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  scheduledAt: string;
  sentAt: string | null;
  dedupeKey?: string;
}

export interface ActivityRecord {
  activityId: string;
  householdId: string;
  userId: string;
  taskId: string | null;
  action: string;
  metadata?: Record<string, string | null>;
  timestamp: string;
}

export interface AIExtractedTask {
  task_title: string;
  description: string;
  due_date: string | null;
  due_time: string | null;
  assignee: string | null;
  assignee_user_id: string | null;
  priority: TaskPriority;
  category: TaskCategory;
  recurrence: RecurrenceRule;
  subtasks?: SubtaskItem[];
  clarification_needed: string | null;
  clarification_fields?: Array<'due_date' | 'due_time' | 'assignee' | 'title'>;
  confidence?: number;
  engine: 'gemini' | 'local-parser';
}

export interface AIExtractionResult extends AIExtractedTask {
  tasks: AIExtractedTask[];
}
