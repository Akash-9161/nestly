import type {
  AIExtractedTask,
  HouseholdSnapshot,
  RecurrenceRule,
  ReminderPreferences,
  SubtaskItem,
  Task,
  TaskCategory,
  TaskPriority,
  TaskStatus,
} from '../types/nestly';

const TOKEN_KEY = 'nestly_session_token';

export interface CreateTaskPayload {
  title: string;
  description: string;
  assignedTo: string;
  dueDate: string | null;
  dueTime: string | null;
  timeLabel?: string | null;
  priority: TaskPriority;
  category: TaskCategory;
  recurrence: RecurrenceRule;
  subtasks?: SubtaskItem[];
  sourceMessage?: string;
}

export interface UpdateTaskPayload {
  title?: string;
  description?: string;
  assignedTo?: string;
  dueDate?: string | null;
  dueTime?: string | null;
  priority?: TaskPriority;
  category?: TaskCategory;
  status?: TaskStatus;
  recurrence?: RecurrenceRule;
  subtasks?: SubtaskItem[];
}

export interface NestlyClient {
  mode: 'firebase' | 'local-server';
  hasSession(): boolean;
  getSnapshot(): Promise<HouseholdSnapshot>;
  subscribe(onUpdate: (snapshot: HouseholdSnapshot) => void): () => void;
  signup(params: { name: string; email: string; password: string; timezone: string }): Promise<HouseholdSnapshot>;
  login(params: { email: string; password: string }): Promise<HouseholdSnapshot>;
  demoLogin(persona: 'akash' | 'maya'): Promise<HouseholdSnapshot>;
  resetDemo(): Promise<HouseholdSnapshot>;
  logout(): Promise<void>;
  updateProfile(patch: {
    name?: string;
    timezone?: string;
    onboardingCompleted?: boolean;
    reminderPreferences?: Partial<ReminderPreferences>;
  }): Promise<HouseholdSnapshot>;
  createHousehold(params: {
    householdName: string;
    groupType?: 'couple' | 'family' | 'event';
  }): Promise<HouseholdSnapshot>;
  joinHousehold(inviteCode: string): Promise<HouseholdSnapshot>;
  extractTask(message: string, timezone: string): Promise<AIExtractedTask>;
  createTask(payload: CreateTaskPayload): Promise<{ task: Task; snapshot: HouseholdSnapshot }>;
  updateTask(taskId: string, patch: UpdateTaskPayload): Promise<{ task: Task; snapshot: HouseholdSnapshot }>;
  deleteTask(taskId: string): Promise<HouseholdSnapshot>;
  nudgeTask(taskId: string): Promise<HouseholdSnapshot>;
  markNotificationRead(notificationId: string): Promise<HouseholdSnapshot>;
  markAllNotificationsRead(): Promise<HouseholdSnapshot>;
  registerPushToken(token: string): Promise<void>;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(path, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const localServerClient: NestlyClient = {
  mode: 'local-server',

  hasSession() {
    return Boolean(sessionStorage.getItem(TOKEN_KEY));
  },

  async getSnapshot() {
    return apiFetch<HouseholdSnapshot>('/api/snapshot');
  },

  subscribe(onUpdate) {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!token) return () => {};
    const source = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    const refresh = async () => {
      try {
        const snap = await localServerClient.getSnapshot();
        onUpdate(snap);
      } catch {
        // Ignore transient reconnect failures
      }
    };
    source.addEventListener('sync', refresh);
    return () => {
      source.removeEventListener('sync', refresh);
      source.close();
    };
  },

  async signup(params) {
    const res = await apiFetch<{ token: string; snapshot: HouseholdSnapshot }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    sessionStorage.setItem(TOKEN_KEY, res.token);
    return res.snapshot;
  },

  async login(params) {
    const res = await apiFetch<{ token: string; snapshot: HouseholdSnapshot }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    sessionStorage.setItem(TOKEN_KEY, res.token);
    return res.snapshot;
  },

  async demoLogin(persona) {
    const res = await apiFetch<{ token: string; snapshot: HouseholdSnapshot }>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ persona }),
    });
    sessionStorage.setItem(TOKEN_KEY, res.token);
    return res.snapshot;
  },

  async resetDemo() {
    const res = await apiFetch<{ token: string; snapshot: HouseholdSnapshot }>('/api/demo/reset', {
      method: 'POST',
    });
    sessionStorage.setItem(TOKEN_KEY, res.token);
    return res.snapshot;
  },

  async logout() {
    sessionStorage.removeItem(TOKEN_KEY);
  },

  async updateProfile(patch) {
    const res = await apiFetch<{ snapshot: HouseholdSnapshot }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return res.snapshot;
  },

  async createHousehold(params) {
    const res = await apiFetch<{ snapshot: HouseholdSnapshot }>('/api/households', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return res.snapshot;
  },

  async joinHousehold(inviteCode) {
    const res = await apiFetch<{ snapshot: HouseholdSnapshot }>('/api/households/join', {
      method: 'POST',
      body: JSON.stringify({ inviteCode }),
    });
    return res.snapshot;
  },

  async extractTask(message, timezone) {
    return apiFetch<AIExtractedTask>('/api/ai/extract-task', {
      method: 'POST',
      body: JSON.stringify({ message, timezone }),
    });
  },

  async createTask(payload) {
    return apiFetch<{ task: Task; snapshot: HouseholdSnapshot }>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateTask(taskId, patch) {
    return apiFetch<{ task: Task; snapshot: HouseholdSnapshot }>(
      `/api/tasks/${encodeURIComponent(taskId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  },

  async deleteTask(taskId) {
    const res = await apiFetch<{ snapshot: HouseholdSnapshot }>(
      `/api/tasks/${encodeURIComponent(taskId)}`,
      { method: 'DELETE' },
    );
    return res.snapshot;
  },

  async nudgeTask(taskId) {
    const res = await apiFetch<{ snapshot: HouseholdSnapshot }>(
      `/api/tasks/${encodeURIComponent(taskId)}/nudge`,
      { method: 'POST' },
    );
    return res.snapshot;
  },

  async markNotificationRead(notificationId) {
    const res = await apiFetch<{ snapshot: HouseholdSnapshot }>(
      `/api/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'POST' },
    );
    return res.snapshot;
  },

  async markAllNotificationsRead() {
    const res = await apiFetch<{ snapshot: HouseholdSnapshot }>('/api/notifications/read-all', {
      method: 'POST',
    });
    return res.snapshot;
  },

  async registerPushToken(token) {
    await apiFetch('/api/notifications/fcm-token', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  },
};
