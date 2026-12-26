import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createNestlyApp } from '../server/app.ts';
import { NestlyDatabase } from '../server/db.ts';
import { parseBatchLocally, parseTaskLocally } from '../server/gemini.ts';
import { toPublicUser } from '../server/auth.ts';

let db: NestlyDatabase;
let appRef: ReturnType<typeof createNestlyApp>;

async function api<T>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  return appRef.inject<T>({
    method: options.method || 'GET',
    path,
    token: options.token,
    body: options.body,
  });
}

before(async () => {
  db = await NestlyDatabase.create({ dbPath: ':memory:' });
  appRef = createNestlyApp(db);
});

after(() => {
  appRef.scheduler.stop();
});

describe('Nestly End-to-End Platform', () => {
  it('completes the full Akash & Partner household task journey', async () => {
    // Step 1: Akash creates an account
    const akashSignup = await api<{
      token: string;
      snapshot: { user: { userId: string; name: string } };
    }>('/api/auth/signup', {
      method: 'POST',
      body: {
        name: 'Akash',
        email: 'akash.journey@example.com',
        password: 'password123',
        timezone: 'Asia/Kolkata',
      },
    });
    assert.equal(akashSignup.status, 201);
    const akashToken = akashSignup.data.token;
    const akashId = akashSignup.data.snapshot.user.userId;

    // Step 2: Akash creates household "Our Home"
    const hhRes = await api<{
      snapshot: { household: { householdId: string; householdName: string; inviteCode: string } };
    }>('/api/households', {
      method: 'POST',
      token: akashToken,
      body: { householdName: 'Our Home', groupType: 'couple' },
    });
    assert.equal(hhRes.status, 201);
    assert.equal(hhRes.data.snapshot.household.householdName, 'Our Home');
    const inviteCode = hhRes.data.snapshot.household.inviteCode;

    // Step 3-4: Partner signs up and joins "Our Home"
    const partnerSignup = await api<{ token: string; snapshot: { user: { userId: string } } }>(
      '/api/auth/signup',
      {
        method: 'POST',
        body: {
          name: 'Priya',
          email: 'priya.journey@example.com',
          password: 'password123',
          timezone: 'Asia/Kolkata',
        },
      },
    );
    assert.equal(partnerSignup.status, 201);
    const partnerToken = partnerSignup.data.token;
    const partnerId = partnerSignup.data.snapshot.user.userId;

    const joinRes = await api<{
      snapshot: { household: { members: string[] } };
    }>('/api/households/join', {
      method: 'POST',
      token: partnerToken,
      body: { inviteCode },
    });
    assert.equal(joinRes.status, 200);
    assert.equal(joinRes.data.snapshot.household.members.length, 2);

    // Step 5-6: Akash extracts "Pay electricity bill tomorrow at 10 AM."
    const extractRes = await api<{
      task_title: string;
      due_date: string | null;
      due_time: string | null;
      category: string;
    }>('/api/ai/extract-task', {
      method: 'POST',
      token: akashToken,
      body: {
        message: 'Pay electricity bill tomorrow at 10 AM.',
        timezone: 'Asia/Kolkata',
      },
    });
    assert.equal(extractRes.status, 200);
    assert.match(extractRes.data.task_title, /Pay electricity bill/i);
    assert.ok(extractRes.data.due_date);
    assert.equal(extractRes.data.due_time, '10:00');
    assert.equal(extractRes.data.category, 'bills');

    // Step 7-8: Akash assigns task to his partner
    const createRes = await api<{ task: { taskId: string; assignedTo: string } }>('/api/tasks', {
      method: 'POST',
      token: akashToken,
      body: {
        title: extractRes.data.task_title,
        description: 'Clear electricity bill before due time.',
        assignedTo: partnerId,
        dueDate: extractRes.data.due_date,
        dueTime: extractRes.data.due_time,
        priority: 'high',
        category: extractRes.data.category,
        recurrence: { frequency: 'monthly', interval: 1 },
        sourceMessage: 'Pay electricity bill tomorrow at 10 AM.',
      },
    });
    assert.equal(createRes.status, 201);
    const taskId = createRes.data.task.taskId;

    // Step 9: Partner receives assignment notification
    const partnerSnap1 = await api<{
      notifications: Array<{ type: string; taskId: string | null }>;
    }>('/api/snapshot', { token: partnerToken });
    assert.ok(
      partnerSnap1.data.notifications.some(
        (n) => n.type === 'task_assigned' && n.taskId === taskId,
      ),
    );

    // Step 10: Partner accepts and completes the task
    const acceptRes = await api<{ task: { status: string } }>(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      token: partnerToken,
      body: { status: 'accepted' },
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.task.status, 'accepted');

    const completeRes = await api<{ task: { status: string; completedAt: string | null } }>(
      `/api/tasks/${taskId}`,
      {
        method: 'PATCH',
        token: partnerToken,
        body: { status: 'completed' },
      },
    );
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.data.task.status, 'completed');
    assert.ok(completeRes.data.task.completedAt);

    // Step 11-12: Akash receives completion notification, both see completed task + recurring next occurrence
    const akashSnap2 = await api<{
      tasks: Array<{ taskId: string; status: string; title: string }>;
      notifications: Array<{ type: string; taskId: string | null }>;
    }>('/api/snapshot', { token: akashToken });

    assert.ok(
      akashSnap2.data.notifications.some(
        (n) => n.type === 'task_completed' && n.taskId === taskId,
      ),
    );
    const completedTask = akashSnap2.data.tasks.find((t) => t.taskId === taskId);
    assert.equal(completedTask?.status, 'completed');

    // Monthly recurrence spawned the next pending occurrence automatically
    const nextOccurrence = akashSnap2.data.tasks.find(
      (t) => t.taskId !== taskId && t.title === 'Pay electricity bill' && t.status === 'pending',
    );
    assert.ok(nextOccurrence);
    assert.ok(akashId);
  });

  it('handles AI clarification prompts and invalid inputs cleanly', async () => {
    const seed = await db.seedDemoData();
    const akash = toPublicUser((await db.getUserById(seed.akashId))!);
    const members = await db.getHouseholdMembers(seed.householdId);

    // Example 1: Clear date + time -> no clarification
    const train = parseTaskLocally({
      input: 'Book train tickets tomorrow at 8 AM.',
      currentUser: akash,
      members,
      local: { ymd: '2026-12-14', weekdayIndex: 1, weekdayName: 'Monday' },
    });
    assert.equal(train.task_title, 'Book train tickets');
    assert.equal(train.due_date, '2026-12-15');
    assert.equal(train.due_time, '08:00');
    assert.equal(train.assignee, 'Akash');
    assert.equal(train.clarification_needed, null);

    // Example 2: Unknown assignee Rahul -> asks clarification
    const rahul = parseTaskLocally({
      input: 'Remind Rahul to pay the electricity bill by Friday.',
      currentUser: akash,
      members,
      local: { ymd: '2026-12-14', weekdayIndex: 1, weekdayName: 'Monday' },
    });
    assert.equal(rahul.task_title, 'Pay the electricity bill');
    assert.equal(rahul.due_date, '2026-12-18');
    assert.equal(rahul.assignee, 'Rahul');
    assert.equal(rahul.assignee_user_id, null);
    assert.ok(rahul.clarification_needed);

    // Example 3: Vague time "tonight" -> does NOT invent clock time, asks clarification
    const meds = parseTaskLocally({
      input: 'Buy medicines for Mom tonight.',
      currentUser: akash,
      members,
      local: { ymd: '2026-12-14', weekdayIndex: 1, weekdayName: 'Monday' },
    });
    assert.equal(meds.due_date, '2026-12-14');
    assert.equal(meds.due_time, null);
    assert.equal(meds.category, 'medicine');
    assert.ok(meds.clarification_needed);

    // Empty message via API returns 400
    const login = await api<{ token: string }>('/api/auth/demo', {
      method: 'POST',
      body: { persona: 'akash' },
    });
    const invalidAi = await api<{ error: string }>('/api/ai/extract-task', {
      method: 'POST',
      token: login.data.token,
      body: { message: '   ' },
    });
    assert.equal(invalidAi.status, 400);
  });

  it('enforces household privacy and rejects unauthorized cross-household access', async () => {
    const demo = await api<{
      token: string;
      snapshot: { tasks: Array<{ taskId: string }> };
    }>('/api/auth/demo', {
      method: 'POST',
      body: { persona: 'akash' },
    });
    const targetTaskId = demo.data.snapshot.tasks[0].taskId;

    const outsider = await api<{ token: string }>('/api/auth/signup', {
      method: 'POST',
      body: {
        name: 'Outsider',
        email: 'outsider@example.com',
        password: 'password123',
        timezone: 'UTC',
      },
    });
    await api('/api/households', {
      method: 'POST',
      token: outsider.data.token,
      body: { householdName: 'Other House' },
    });

    const forbiddenRead = await api(`/api/tasks/${targetTaskId}`, {
      token: outsider.data.token,
    });
    assert.equal(forbiddenRead.status, 403);

    const forbiddenPatch = await api(`/api/tasks/${targetTaskId}`, {
      method: 'PATCH',
      token: outsider.data.token,
      body: { status: 'completed' },
    });
    assert.equal(forbiddenPatch.status, 403);
  });

  it('runs server-side reminder & overdue scheduler without duplicates', async () => {
    const seed = await db.seedDemoData();
    // Create a task due 20 minutes from a fixed reference timestamp in UTC
    const user = (await db.updateUser(seed.akashId, { timezone: 'UTC' }))!;
    const baseMs = Date.UTC(2026, 11, 20, 10, 0, 0);
    const taskId = 'task_sched_test';

    await db.insertTask({
      taskId,
      householdId: seed.householdId,
      title: 'Check water filter',
      description: 'Scheduler test task',
      assignedTo: user.userId,
      createdBy: user.userId,
      dueDate: '2026-12-20',
      dueTime: '10:20',
      priority: 'medium',
      category: 'household',
      status: 'pending',
      recurrence: { frequency: 'none' },
      subtasks: [],
      createdAt: new Date(baseMs - 3_600_000).toISOString(),
      updatedAt: new Date(baseMs - 3_600_000).toISOString(),
      completedAt: null,
    });

    // At 10:00 (20 mins before 10:20, within 30m lead time) -> sends 1 reminder
    const cycle1 = await appRef.scheduler.runCycle(baseMs);
    assert.equal(cycle1.remindersSent, 1);

    // Running again at 10:05 does NOT duplicate reminder
    const cycle2 = await appRef.scheduler.runCycle(baseMs + 5 * 60_000);
    assert.equal(cycle2.remindersSent, 0);

    // At 10:25 (past 10:20) -> marks overdue & sends overdue notification once
    const cycle3 = await appRef.scheduler.runCycle(baseMs + 25 * 60_000);
    assert.equal(cycle3.markedOverdue, 1);
    assert.equal((await db.getTaskById(taskId))?.status, 'overdue');

    const cycle4 = await appRef.scheduler.runCycle(baseMs + 30 * 60_000);
    assert.equal(cycle4.markedOverdue, 0);
  });

  it('supports multi-task chat extraction, checklists, and rate-limited partner nudges', async () => {
    const seed = await db.seedDemoData();
    const akash = toPublicUser((await db.getUserById(seed.akashId))!);
    const members = await db.getHouseholdMembers(seed.householdId);

    // Multi-task chat snippet splits into 2 structured tasks
    const batch = parseBatchLocally({
      input: 'Pay Wi-Fi bill tomorrow at 9 AM and remind Maya to buy medicines tonight',
      currentUser: akash,
      members,
      local: { ymd: '2026-12-14', weekdayIndex: 1, weekdayName: 'Monday' },
    });
    assert.equal(batch.tasks.length, 2);
    assert.match(batch.tasks[0].task_title, /Pay Wi-Fi bill/i);
    assert.equal(batch.tasks[0].due_date, '2026-12-15');
    assert.equal(batch.tasks[0].due_time, '09:00');
    assert.equal(batch.tasks[1].assignee, 'Maya');
    assert.equal(batch.tasks[1].category, 'medicine');

    // Checklist extraction from colon list
    const grocery = parseBatchLocally({
      input: 'Buy groceries: milk, eggs, sourdough bread',
      currentUser: akash,
      members,
      local: { ymd: '2026-12-14', weekdayIndex: 1, weekdayName: 'Monday' },
    });
    assert.equal(grocery.tasks.length, 1);
    assert.equal(grocery.tasks[0].subtasks?.length, 3);

    // Save task with subtasks & nudge partner with cooldown
    const loginAkash = await api<{ token: string }>('/api/auth/demo', {
      method: 'POST',
      body: { persona: 'akash' },
    });
    const created = await api<{ task: { taskId: string; subtasks: Array<{ id: string; done: boolean }> } }>(
      '/api/tasks',
      {
        method: 'POST',
        token: loginAkash.data.token,
        body: {
          title: 'Pick up party supplies',
          description: 'Checklist test',
          assignedTo: seed.mayaId,
          priority: 'medium',
          category: 'groceries',
          subtasks: [{ id: 's1', text: 'Sparkling water', done: false }],
        },
      },
    );
    assert.equal(created.status, 201);
    assert.equal(created.data.task.subtasks.length, 1);

    const toggled = await api<{ task: { subtasks: Array<{ done: boolean }> } }>(
      `/api/tasks/${created.data.task.taskId}`,
      {
        method: 'PATCH',
        token: loginAkash.data.token,
        body: { subtasks: [{ id: 's1', text: 'Sparkling water', done: true }] },
      },
    );
    assert.equal(toggled.status, 200);
    assert.equal(toggled.data.task.subtasks[0].done, true);

    const nudge1 = await api(`/api/tasks/${created.data.task.taskId}/nudge`, {
      method: 'POST',
      token: loginAkash.data.token,
    });
    assert.equal(nudge1.status, 200);

    // Immediate second nudge is rate-limited (429)
    const nudge2 = await api(`/api/tasks/${created.data.task.taskId}/nudge`, {
      method: 'POST',
      token: loginAkash.data.token,
    });
    assert.equal(nudge2.status, 429);
  });
});
