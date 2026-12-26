import type { DatabaseSync as DatabaseSyncType, SQLInputValue } from 'node:sqlite';
import { createClient, type Client, type InValue } from '@libsql/client/http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from './auth.ts';
import type {
  ActivityRecord,
  HouseholdRecord,
  NotificationRecord,
  PublicUser,
  RecurrenceRule,
  ReminderPreferences,
  SubtaskItem,
  TaskRecord,
  UserRecord,
} from './types.ts';

export const DEFAULT_REMINDER_PREFS: ReminderPreferences = {
  enabled: true,
  leadMinutes: 30,
  notifyOnAssignment: true,
  notifyOnCompletion: true,
  notifyOnOverdue: true,
  browserPushEnabled: true,
};

function formatYmdOffset(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface SqlDriver {
  kind: 'sqlite' | 'turso';
  exec(sql: string): Promise<void>;
  get(sql: string, args?: unknown[]): Promise<Record<string, unknown> | undefined>;
  all(sql: string, args?: unknown[]): Promise<Record<string, unknown>[]>;
  run(sql: string, args?: unknown[]): Promise<{ changes: number }>;
}

class LocalSqliteDriver implements SqlDriver {
  kind: 'sqlite' = 'sqlite';
  private db: DatabaseSyncType;

  private constructor(db: DatabaseSyncType) {
    this.db = db;
  }

  static async open(dbPath: string): Promise<LocalSqliteDriver> {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    return new LocalSqliteDriver(db);
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async get(sql: string, args: unknown[] = []): Promise<Record<string, unknown> | undefined> {
    return this.db
      .prepare(sql)
      .get(...(args as SQLInputValue[])) as Record<string, unknown> | undefined;
  }

  async all(sql: string, args: unknown[] = []): Promise<Record<string, unknown>[]> {
    return this.db
      .prepare(sql)
      .all(...(args as SQLInputValue[])) as Record<string, unknown>[];
  }

  async run(sql: string, args: unknown[] = []): Promise<{ changes: number }> {
    const res = this.db.prepare(sql).run(...(args as SQLInputValue[]));
    return { changes: Number(res.changes) };
  }
}

class TursoDriver implements SqlDriver {
  kind: 'turso' = 'turso';
  private client: Client;

  constructor(url: string, authToken?: string) {
    this.client = createClient({
      url,
      authToken: authToken || undefined,
    });
  }

  async exec(sql: string): Promise<void> {
    await this.client.executeMultiple(sql);
  }

  async get(sql: string, args: unknown[] = []): Promise<Record<string, unknown> | undefined> {
    const res = await this.client.execute({ sql, args: args as InValue[] });
    const row = res.rows[0];
    return row ? (Object.fromEntries(Object.entries(row)) as Record<string, unknown>) : undefined;
  }

  async all(sql: string, args: unknown[] = []): Promise<Record<string, unknown>[]> {
    const res = await this.client.execute({ sql, args: args as InValue[] });
    return res.rows.map((r) => Object.fromEntries(Object.entries(r)) as Record<string, unknown>);
  }

  async run(sql: string, args: unknown[] = []): Promise<{ changes: number }> {
    const res = await this.client.execute({ sql, args: args as InValue[] });
    return { changes: Number(res.rowsAffected ?? 0) };
  }
}

export class NestlyDatabase {
  private driver: SqlDriver;
  readonly storageKind: 'sqlite' | 'turso';

  private constructor(driver: SqlDriver) {
    this.driver = driver;
    this.storageKind = driver.kind;
  }

  static async create(options: {
    dbPath?: string;
    tursoUrl?: string;
    tursoAuthToken?: string;
  }): Promise<NestlyDatabase> {
    const driver = options.tursoUrl?.trim()
      ? new TursoDriver(options.tursoUrl.trim(), options.tursoAuthToken?.trim())
      : await LocalSqliteDriver.open(options.dbPath || ':memory:');
    const instance = new NestlyDatabase(driver);
    await instance.migrate();
    return instance;
  }

  private async migrate(): Promise<void> {
    await this.driver.exec(`
      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        profile_image TEXT,
        avatar_color TEXT,
        household_id TEXT,
        timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
        onboarding_completed INTEGER NOT NULL DEFAULT 0,
        reminder_preferences TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS households (
        household_id TEXT PRIMARY KEY,
        household_name TEXT NOT NULL,
        created_by TEXT NOT NULL,
        members_json TEXT NOT NULL,
        invite_code TEXT NOT NULL UNIQUE,
        group_type TEXT NOT NULL DEFAULT 'couple',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        task_id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        assigned_to TEXT NOT NULL,
        created_by TEXT NOT NULL,
        due_date TEXT,
        due_time TEXT,
        time_label TEXT,
        priority TEXT NOT NULL DEFAULT 'medium',
        category TEXT NOT NULL DEFAULT 'general',
        status TEXT NOT NULL DEFAULT 'pending',
        recurrence_json TEXT NOT NULL,
        subtasks_json TEXT NOT NULL DEFAULT '[]',
        source_message TEXT,
        last_nudged_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT,
        completed_by TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_household ON tasks(household_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

      CREATE TABLE IF NOT EXISTS notifications (
        notification_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        household_id TEXT NOT NULL,
        task_id TEXT,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        read INTEGER NOT NULL DEFAULT 0,
        scheduled_at TEXT NOT NULL,
        sent_at TEXT,
        dedupe_key TEXT UNIQUE
      );

      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);

      CREATE TABLE IF NOT EXISTS activity (
        activity_id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        task_id TEXT,
        action TEXT NOT NULL,
        metadata_json TEXT,
        timestamp TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_activity_household ON activity(household_id);

      CREATE TABLE IF NOT EXISTS fcm_tokens (
        token_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token TEXT NOT NULL UNIQUE,
        platform TEXT NOT NULL DEFAULT 'web',
        updated_at TEXT NOT NULL
      );
    `);

    const cols = (await this.driver.all('PRAGMA table_info(tasks)')) as Array<{ name: string }>;
    if (!cols.some((c) => c.name === 'subtasks_json')) {
      await this.driver.exec("ALTER TABLE tasks ADD COLUMN subtasks_json TEXT NOT NULL DEFAULT '[]';");
    }
    if (!cols.some((c) => c.name === 'last_nudged_at')) {
      await this.driver.exec('ALTER TABLE tasks ADD COLUMN last_nudged_at TEXT;');
    }
  }

  async ensureDemoSeeded(): Promise<void> {
    const row = (await this.driver.get('SELECT COUNT(*) as cnt FROM users')) as
      | { cnt: number }
      | undefined;
    if (!row || Number(row.cnt) === 0) {
      await this.seedDemoData();
    }
  }

  async seedDemoData(): Promise<{
    akashId: string;
    mayaId: string;
    householdId: string;
    inviteCode: string;
  }> {
    await this.driver.exec(`
      DELETE FROM notifications;
      DELETE FROM activity;
      DELETE FROM tasks;
      DELETE FROM households;
      DELETE FROM fcm_tokens;
      DELETE FROM users;
    `);

    const now = new Date();
    const isoNow = now.toISOString();
    const hourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
    const threeHoursAgo = new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString();
    const yesterdayIso = new Date(now.getTime() - 26 * 60 * 60 * 1000).toISOString();

    const akashId = 'user_demo_akash';
    const mayaId = 'user_demo_maya';
    const householdId = 'hh_demo_our_home';
    const inviteCode = 'HOME24';

    const demoPass = hashPassword('nestly123');

    await this.createUser({
      userId: akashId,
      name: 'Akash',
      email: 'akash@nestly.app',
      passwordHash: demoPass,
      avatarColor: '#244C3A',
      householdId,
      timezone: 'Asia/Kolkata',
      onboardingCompleted: true,
      reminderPreferences: DEFAULT_REMINDER_PREFS,
      createdAt: yesterdayIso,
    });

    await this.createUser({
      userId: mayaId,
      name: 'Maya',
      email: 'maya@nestly.app',
      passwordHash: demoPass,
      avatarColor: '#4D735D',
      householdId,
      timezone: 'Asia/Kolkata',
      onboardingCompleted: true,
      reminderPreferences: DEFAULT_REMINDER_PREFS,
      createdAt: yesterdayIso,
    });

    await this.createHousehold({
      householdId,
      householdName: 'Our Home',
      createdBy: akashId,
      members: [akashId, mayaId],
      inviteCode,
      groupType: 'couple',
      createdAt: yesterdayIso,
    });

    const sampleTasks: TaskRecord[] = [
      {
        taskId: 'task_demo_1',
        householdId,
        title: 'Buy medicines for Mom',
        description: 'Pick up blood pressure refill and vitamin D strips from Apollo Pharmacy.',
        assignedTo: akashId,
        createdBy: mayaId,
        dueDate: formatYmdOffset(0),
        dueTime: '19:30',
        timeLabel: 'Evening',
        priority: 'high',
        category: 'medicine',
        status: 'accepted',
        recurrence: { frequency: 'none' },
        subtasks: [
          { id: 'sub_med_1', text: 'Blood pressure refill', done: true },
          { id: 'sub_med_2', text: 'Vitamin D3 strips', done: false },
        ],
        sourceMessage: 'Buy medicines for Mom this evening.',
        createdAt: threeHoursAgo,
        updatedAt: hourAgo,
        completedAt: null,
        completedBy: null,
      },
      {
        taskId: 'task_demo_2',
        householdId,
        title: 'Pay electricity bill',
        description: 'Clear monthly BESCOM electricity bill before late fee applies.',
        assignedTo: mayaId,
        createdBy: akashId,
        dueDate: formatYmdOffset(1),
        dueTime: '10:00',
        priority: 'high',
        category: 'bills',
        status: 'pending',
        recurrence: { frequency: 'monthly', interval: 1, dayOfMonth: 15 },
        subtasks: [],
        sourceMessage: 'Remind Maya to pay the electricity bill tomorrow at 10 AM.',
        createdAt: hourAgo,
        updatedAt: hourAgo,
        completedAt: null,
        completedBy: null,
      },
      {
        taskId: 'task_demo_3',
        householdId,
        title: 'Collect weekly groceries',
        description: 'Fresh vegetables, oat milk, sourdough bread, and coffee beans.',
        assignedTo: akashId,
        createdBy: akashId,
        dueDate: formatYmdOffset(-1),
        dueTime: '18:00',
        priority: 'medium',
        category: 'groceries',
        status: 'overdue',
        recurrence: { frequency: 'weekly', interval: 1, dayOfWeek: 0 },
        subtasks: [
          { id: 'sub_groc_1', text: 'Fresh vegetables & spinach', done: true },
          { id: 'sub_groc_2', text: 'Oat milk (2 cartons)', done: false },
          { id: 'sub_groc_3', text: 'Sourdough bread', done: false },
          { id: 'sub_groc_4', text: 'Filter coffee beans', done: false },
        ],
        sourceMessage: 'Buy groceries every Sunday at 6 PM.',
        createdAt: yesterdayIso,
        updatedAt: yesterdayIso,
        completedAt: null,
        completedBy: null,
      },
      {
        taskId: 'task_demo_4',
        householdId,
        title: 'Book train tickets for Pune trip',
        description: 'Check Shatabdi morning departure seats for both of us.',
        assignedTo: akashId,
        createdBy: mayaId,
        dueDate: formatYmdOffset(2),
        dueTime: '08:00',
        priority: 'medium',
        category: 'travel',
        status: 'in_progress',
        recurrence: { frequency: 'none' },
        subtasks: [],
        sourceMessage: 'Book train tickets in 2 days at 8 AM.',
        createdAt: threeHoursAgo,
        updatedAt: hourAgo,
        completedAt: null,
        completedBy: null,
      },
      {
        taskId: 'task_demo_5',
        householdId,
        title: 'Schedule dental checkup',
        description: 'Call Dr. Nair clinic for a Saturday morning slot.',
        assignedTo: mayaId,
        createdBy: mayaId,
        dueDate: formatYmdOffset(4),
        dueTime: '11:30',
        priority: 'low',
        category: 'appointments',
        status: 'rescheduled',
        recurrence: { frequency: 'none' },
        subtasks: [],
        sourceMessage: 'Schedule the dental appointment next week.',
        createdAt: yesterdayIso,
        updatedAt: hourAgo,
        completedAt: null,
        completedBy: null,
      },
      {
        taskId: 'task_demo_6',
        householdId,
        title: 'Pay monthly apartment rent',
        description: 'Bank transfer to landlord + download rent receipt.',
        assignedTo: akashId,
        createdBy: mayaId,
        dueDate: formatYmdOffset(0),
        dueTime: '09:00',
        priority: 'urgent',
        category: 'bills',
        status: 'completed',
        recurrence: { frequency: 'monthly', interval: 1, dayOfMonth: 1 },
        subtasks: [],
        sourceMessage: 'Pay rent every month on the 1st.',
        createdAt: yesterdayIso,
        updatedAt: hourAgo,
        completedAt: hourAgo,
        completedBy: akashId,
      },
    ];

    for (const task of sampleTasks) {
      await this.insertTask(task);
    }

    await this.addActivity({
      activityId: 'act_demo_1',
      householdId,
      userId: mayaId,
      taskId: 'task_demo_1',
      action: 'Maya assigned "Buy medicines for Mom" to Akash',
      timestamp: threeHoursAgo,
    });
    await this.addActivity({
      activityId: 'act_demo_2',
      householdId,
      userId: akashId,
      taskId: 'task_demo_1',
      action: 'Akash accepted "Buy medicines for Mom"',
      timestamp: hourAgo,
    });
    await this.addActivity({
      activityId: 'act_demo_3',
      householdId,
      userId: akashId,
      taskId: 'task_demo_6',
      action: 'Akash completed "Pay monthly apartment rent"',
      timestamp: hourAgo,
    });
    await this.addActivity({
      activityId: 'act_demo_4',
      householdId,
      userId: akashId,
      taskId: 'task_demo_2',
      action: 'Akash assigned "Pay electricity bill" to Maya',
      timestamp: hourAgo,
    });

    await this.addNotification({
      notificationId: 'notif_demo_1',
      userId: mayaId,
      householdId,
      taskId: 'task_demo_2',
      type: 'task_assigned',
      title: 'New task assigned',
      message: 'Akash assigned "Pay electricity bill" to you.',
      read: false,
      scheduledAt: hourAgo,
      sentAt: hourAgo,
      dedupeKey: 'demo_notif_1',
    });
    await this.addNotification({
      notificationId: 'notif_demo_2',
      userId: akashId,
      householdId,
      taskId: 'task_demo_3',
      type: 'task_overdue',
      title: 'Overdue task',
      message: '"Collect weekly groceries" is past its deadline.',
      read: false,
      scheduledAt: isoNow,
      sentAt: isoNow,
      dedupeKey: 'demo_notif_2',
    });
    await this.addNotification({
      notificationId: 'notif_demo_3',
      userId: mayaId,
      householdId,
      taskId: 'task_demo_6',
      type: 'task_completed',
      title: 'Task completed',
      message: 'Akash completed "Pay monthly apartment rent".',
      read: true,
      scheduledAt: hourAgo,
      sentAt: hourAgo,
      dedupeKey: 'demo_notif_3',
    });

    return { akashId, mayaId, householdId, inviteCode };
  }

  // --- Users ---
  async createUser(user: UserRecord): Promise<void> {
    await this.driver.run(
      `INSERT INTO users (
        user_id, name, email, password_hash, profile_image, avatar_color,
        household_id, timezone, onboarding_completed, reminder_preferences, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.userId,
        user.name,
        user.email.toLowerCase(),
        user.passwordHash,
        user.profileImage ?? null,
        user.avatarColor ?? '#244C3A',
        user.householdId,
        user.timezone,
        user.onboardingCompleted ? 1 : 0,
        JSON.stringify(user.reminderPreferences),
        user.createdAt,
      ],
    );
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.driver.get('SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);
    return row ? this.mapUser(row) : null;
  }

  async getUserById(userId: string): Promise<UserRecord | null> {
    const row = await this.driver.get('SELECT * FROM users WHERE user_id = ?', [userId]);
    return row ? this.mapUser(row) : null;
  }

  async updateUser(
    userId: string,
    patch: Partial<
      Pick<
        UserRecord,
        'name' | 'householdId' | 'timezone' | 'onboardingCompleted' | 'reminderPreferences' | 'profileImage'
      >
    >,
  ): Promise<UserRecord | null> {
    const current = await this.getUserById(userId);
    if (!current) return null;
    const next: UserRecord = {
      ...current,
      ...patch,
      reminderPreferences: patch.reminderPreferences
        ? { ...current.reminderPreferences, ...patch.reminderPreferences }
        : current.reminderPreferences,
    };
    await this.driver.run(
      `UPDATE users SET name = ?, household_id = ?, timezone = ?, onboarding_completed = ?, reminder_preferences = ?, profile_image = ? WHERE user_id = ?`,
      [
        next.name,
        next.householdId,
        next.timezone,
        next.onboardingCompleted ? 1 : 0,
        JSON.stringify(next.reminderPreferences),
        next.profileImage ?? null,
        userId,
      ],
    );
    return next;
  }

  async getHouseholdMembers(householdId: string): Promise<PublicUser[]> {
    const rows = await this.driver.all(
      'SELECT * FROM users WHERE household_id = ? ORDER BY created_at ASC',
      [householdId],
    );
    return rows.map((r) => {
      const u = this.mapUser(r);
      const { passwordHash: _p, ...pub } = u;
      return pub;
    });
  }

  // --- Households ---
  async createHousehold(hh: HouseholdRecord): Promise<void> {
    await this.driver.run(
      `INSERT INTO households (household_id, household_name, created_by, members_json, invite_code, group_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        hh.householdId,
        hh.householdName,
        hh.createdBy,
        JSON.stringify(hh.members),
        hh.inviteCode.toUpperCase(),
        hh.groupType,
        hh.createdAt,
      ],
    );
  }

  async getHouseholdById(householdId: string): Promise<HouseholdRecord | null> {
    const row = await this.driver.get('SELECT * FROM households WHERE household_id = ?', [
      householdId,
    ]);
    return row ? this.mapHousehold(row) : null;
  }

  async getHouseholdByInviteCode(code: string): Promise<HouseholdRecord | null> {
    const row = await this.driver.get('SELECT * FROM households WHERE invite_code = ?', [
      code.trim().toUpperCase(),
    ]);
    return row ? this.mapHousehold(row) : null;
  }

  async addMemberToHousehold(
    householdId: string,
    userId: string,
  ): Promise<HouseholdRecord | null> {
    const hh = await this.getHouseholdById(householdId);
    if (!hh) return null;
    if (!hh.members.includes(userId)) {
      const updatedMembers = [...hh.members, userId];
      await this.driver.run('UPDATE households SET members_json = ? WHERE household_id = ?', [
        JSON.stringify(updatedMembers),
        householdId,
      ]);
      hh.members = updatedMembers;
    }
    await this.updateUser(userId, { householdId });
    return hh;
  }

  // --- Tasks ---
  async insertTask(task: TaskRecord): Promise<void> {
    await this.driver.run(
      `INSERT INTO tasks (
        task_id, household_id, title, description, assigned_to, created_by,
        due_date, due_time, time_label, priority, category, status,
        recurrence_json, subtasks_json, source_message, last_nudged_at,
        created_at, updated_at, completed_at, completed_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        task.taskId,
        task.householdId,
        task.title,
        task.description,
        task.assignedTo,
        task.createdBy,
        task.dueDate,
        task.dueTime,
        task.timeLabel ?? null,
        task.priority,
        task.category,
        task.status,
        JSON.stringify(task.recurrence),
        JSON.stringify(task.subtasks ?? []),
        task.sourceMessage ?? null,
        task.lastNudgedAt ?? null,
        task.createdAt,
        task.updatedAt,
        task.completedAt,
        task.completedBy ?? null,
      ],
    );
  }

  async getTaskById(taskId: string): Promise<TaskRecord | null> {
    const row = await this.driver.get('SELECT * FROM tasks WHERE task_id = ?', [taskId]);
    return row ? this.mapTask(row) : null;
  }

  async getTasksForHousehold(householdId: string): Promise<TaskRecord[]> {
    const rows = await this.driver.all(
      'SELECT * FROM tasks WHERE household_id = ? ORDER BY created_at DESC',
      [householdId],
    );
    return rows.map((r) => this.mapTask(r));
  }

  async getAllActiveTasks(): Promise<TaskRecord[]> {
    const rows = await this.driver.all("SELECT * FROM tasks WHERE status != 'completed'");
    return rows.map((r) => this.mapTask(r));
  }

  async updateTask(taskId: string, patch: Partial<TaskRecord>): Promise<TaskRecord | null> {
    const current = await this.getTaskById(taskId);
    if (!current) return null;
    const next: TaskRecord = {
      ...current,
      ...patch,
      updatedAt: patch.updatedAt ?? new Date().toISOString(),
    };
    await this.driver.run(
      `UPDATE tasks SET
        title = ?, description = ?, assigned_to = ?, due_date = ?, due_time = ?,
        time_label = ?, priority = ?, category = ?, status = ?, recurrence_json = ?,
        subtasks_json = ?, last_nudged_at = ?, updated_at = ?, completed_at = ?, completed_by = ?
       WHERE task_id = ?`,
      [
        next.title,
        next.description,
        next.assignedTo,
        next.dueDate,
        next.dueTime,
        next.timeLabel ?? null,
        next.priority,
        next.category,
        next.status,
        JSON.stringify(next.recurrence),
        JSON.stringify(next.subtasks ?? []),
        next.lastNudgedAt ?? null,
        next.updatedAt,
        next.completedAt,
        next.completedBy ?? null,
        taskId,
      ],
    );
    return next;
  }

  async deleteTask(taskId: string): Promise<boolean> {
    const res = await this.driver.run('DELETE FROM tasks WHERE task_id = ?', [taskId]);
    return res.changes > 0;
  }

  // --- Notifications ---
  async addNotification(notif: NotificationRecord): Promise<boolean> {
    try {
      await this.driver.run(
        `INSERT INTO notifications (
          notification_id, user_id, household_id, task_id, type, title, message,
          read, scheduled_at, sent_at, dedupe_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          notif.notificationId,
          notif.userId,
          notif.householdId,
          notif.taskId,
          notif.type,
          notif.title,
          notif.message,
          notif.read ? 1 : 0,
          notif.scheduledAt,
          notif.sentAt,
          notif.dedupeKey ?? null,
        ],
      );
      return true;
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message.includes('UNIQUE') || err.message.includes('constraint'))
      ) {
        return false;
      }
      throw err;
    }
  }

  async getNotificationsForUser(userId: string): Promise<NotificationRecord[]> {
    const rows = await this.driver.all(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY scheduled_at DESC LIMIT 100',
      [userId],
    );
    return rows.map((r) => this.mapNotification(r));
  }

  async markNotificationRead(notificationId: string, userId: string): Promise<boolean> {
    const res = await this.driver.run(
      'UPDATE notifications SET read = 1 WHERE notification_id = ? AND user_id = ?',
      [notificationId, userId],
    );
    return res.changes > 0;
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    await this.driver.run('UPDATE notifications SET read = 1 WHERE user_id = ?', [userId]);
  }

  // --- Activity ---
  async addActivity(entry: ActivityRecord): Promise<void> {
    await this.driver.run(
      `INSERT INTO activity (activity_id, household_id, user_id, task_id, action, metadata_json, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.activityId,
        entry.householdId,
        entry.userId,
        entry.taskId,
        entry.action,
        entry.metadata ? JSON.stringify(entry.metadata) : null,
        entry.timestamp,
      ],
    );
  }

  async getActivityForHousehold(householdId: string): Promise<ActivityRecord[]> {
    const rows = await this.driver.all(
      'SELECT * FROM activity WHERE household_id = ? ORDER BY timestamp DESC LIMIT 100',
      [householdId],
    );
    return rows.map((r) => ({
      activityId: String(r.activity_id),
      householdId: String(r.household_id),
      userId: String(r.user_id),
      taskId: r.task_id ? String(r.task_id) : null,
      action: String(r.action),
      metadata: r.metadata_json ? JSON.parse(String(r.metadata_json)) : undefined,
      timestamp: String(r.timestamp),
    }));
  }

  // --- FCM Token Registration ---
  async registerFcmToken(userId: string, token: string, platform = 'web'): Promise<void> {
    await this.driver.run(
      `INSERT INTO fcm_tokens (token_id, user_id, token, platform, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, updated_at = excluded.updated_at`,
      [`fcm_${crypto.randomUUID()}`, userId, token, platform, new Date().toISOString()],
    );
  }

  private mapUser(r: Record<string, unknown>): UserRecord {
    return {
      userId: String(r.user_id),
      name: String(r.name),
      email: String(r.email),
      passwordHash: String(r.password_hash),
      profileImage: r.profile_image ? String(r.profile_image) : undefined,
      avatarColor: r.avatar_color ? String(r.avatar_color) : '#244C3A',
      householdId: r.household_id ? String(r.household_id) : null,
      timezone: String(r.timezone),
      onboardingCompleted: Boolean(r.onboarding_completed),
      reminderPreferences: {
        ...DEFAULT_REMINDER_PREFS,
        ...(JSON.parse(String(r.reminder_preferences)) as Partial<ReminderPreferences>),
      },
      createdAt: String(r.created_at),
    };
  }

  private mapHousehold(r: Record<string, unknown>): HouseholdRecord {
    return {
      householdId: String(r.household_id),
      householdName: String(r.household_name),
      createdBy: String(r.created_by),
      members: JSON.parse(String(r.members_json)) as string[],
      inviteCode: String(r.invite_code),
      groupType: (String(r.group_type) as HouseholdRecord['groupType']) || 'couple',
      createdAt: String(r.created_at),
    };
  }

  private mapTask(r: Record<string, unknown>): TaskRecord {
    return {
      taskId: String(r.task_id),
      householdId: String(r.household_id),
      title: String(r.title),
      description: String(r.description),
      assignedTo: String(r.assigned_to),
      createdBy: String(r.created_by),
      dueDate: r.due_date ? String(r.due_date) : null,
      dueTime: r.due_time ? String(r.due_time) : null,
      timeLabel: r.time_label ? String(r.time_label) : null,
      priority: String(r.priority) as TaskRecord['priority'],
      category: String(r.category) as TaskRecord['category'],
      status: String(r.status) as TaskRecord['status'],
      recurrence: JSON.parse(String(r.recurrence_json)) as RecurrenceRule,
      subtasks: r.subtasks_json ? (JSON.parse(String(r.subtasks_json)) as SubtaskItem[]) : [],
      sourceMessage: r.source_message ? String(r.source_message) : undefined,
      lastNudgedAt: r.last_nudged_at ? String(r.last_nudged_at) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      completedAt: r.completed_at ? String(r.completed_at) : null,
      completedBy: r.completed_by ? String(r.completed_by) : null,
    };
  }

  private mapNotification(r: Record<string, unknown>): NotificationRecord {
    return {
      notificationId: String(r.notification_id),
      userId: String(r.user_id),
      householdId: String(r.household_id),
      taskId: r.task_id ? String(r.task_id) : null,
      type: String(r.type) as NotificationRecord['type'],
      title: String(r.title),
      message: String(r.message),
      read: Boolean(r.read),
      scheduledAt: String(r.scheduled_at),
      sentAt: r.sent_at ? String(r.sent_at) : null,
      dedupeKey: r.dedupe_key ? String(r.dedupe_key) : undefined,
    };
  }
}
