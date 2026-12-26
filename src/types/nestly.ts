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
  dayOfWeek?: number; // 0-6 (Sun-Sat)
  dayOfMonth?: number; // 1-31
  customLabel?: string;
}

export interface ReminderPreferences {
  enabled: boolean;
  leadMinutes: number; // e.g. 15, 30, 60, 120
  notifyOnAssignment: boolean;
  notifyOnCompletion: boolean;
  notifyOnOverdue: boolean;
  browserPushEnabled: boolean;
}

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  profileImage?: string;
  avatarColor?: string;
  householdId: string | null;
  timezone: string;
  onboardingCompleted: boolean;
  reminderPreferences: ReminderPreferences;
  createdAt: string;
}

export interface Household {
  householdId: string;
  householdName: string;
  createdBy: string;
  members: string[];
  inviteCode: string;
  groupType?: 'couple' | 'family' | 'event';
  createdAt: string;
}

export interface SubtaskItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Task {
  taskId: string;
  householdId: string;
  title: string;
  description: string;
  assignedTo: string;
  createdBy: string;
  dueDate: string | null; // YYYY-MM-DD
  dueTime: string | null; // HH:mm (24h) or null
  timeLabel?: string | null; // e.g., "Evening" when exact time is pending clarification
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

export interface AppNotification {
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
}

export interface ActivityItem {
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
  engine?: 'gemini' | 'local-parser';
  tasks?: AIExtractedTask[];
}

export interface HouseholdSnapshot {
  user: UserProfile;
  household: Household | null;
  members: UserProfile[];
  tasks: Task[];
  notifications: AppNotification[];
  activity: ActivityItem[];
  capabilities: {
    mode: 'firebase' | 'local-server';
    geminiConfigured: boolean;
    schedulerActive: boolean;
  };
}
