import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword, signToken, toPublicUser, verifyPassword, verifyToken } from './auth.ts';
import { DEFAULT_REMINDER_PREFS, type NestlyDatabase } from './db.ts';
import { extractTaskWithAI } from './gemini.ts';
import { ReminderScheduler } from './scheduler.ts';
import { RealtimeHub } from './sse.ts';
import type { PublicUser, TaskRecord, TaskStatus } from './types.ts';
import {
  ValidationError,
  assertNonEmptyString,
  computeNextDueDate,
  validateCategory,
  validateDateString,
  validateEmail,
  validatePriority,
  validateRecurrence,
  validateStatus,
  validateSubtasks,
  validateTimeString,
} from './validation.ts';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 1_000_000) {
      throw new ValidationError('Payload too large', 413);
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new ValidationError('Request body must be a JSON object');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError('Malformed JSON body');
  }
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[crypto.randomInt(chars.length)];
  }
  return out;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

export function createNestlyApp(db: NestlyDatabase, options: { staticDir?: string } = {}) {
  const hub = new RealtimeHub();
  const scheduler = new ReminderScheduler(db, hub);
  const staticRoot =
    options.staticDir && fs.existsSync(options.staticDir)
      ? path.resolve(options.staticDir)
      : null;

  async function buildSnapshot(user: PublicUser) {
    const household = user.householdId ? await db.getHouseholdById(user.householdId) : null;
    const members = household ? await db.getHouseholdMembers(household.householdId) : [user];
    const tasks = household ? await db.getTasksForHousehold(household.householdId) : [];
    const notifications = await db.getNotificationsForUser(user.userId);
    const activity = household ? await db.getActivityForHousehold(household.householdId) : [];

    return {
      user,
      household,
      members,
      tasks,
      notifications,
      activity,
      capabilities: {
        mode: 'local-server' as const,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        schedulerActive: true,
      },
    };
  }

  async function authenticate(req: IncomingMessage, url: URL): Promise<PublicUser> {
    const authHeader = req.headers.authorization;
    const queryToken = url.searchParams.get('token');
    const rawToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : queryToken || '';
    const userId = rawToken ? verifyToken(rawToken) : null;
    if (!userId) {
      throw new ValidationError('Authentication required.', 401);
    }
    const user = await db.getUserById(userId);
    if (!user) {
      throw new ValidationError('Session is no longer valid.', 401);
    }
    return toPublicUser(user);
  }

  async function requireHouseholdMember(user: PublicUser) {
    if (!user.householdId) {
      throw new ValidationError('Please create or join a household first.', 400);
    }
    const household = await db.getHouseholdById(user.householdId);
    if (!household || !household.members.includes(user.userId)) {
      throw new ValidationError('You are not authorized to access this household.', 403);
    }
    return household;
  }

  const handleRequest = async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const method = req.method || 'GET';

    try {
      // Serve built PWA static assets in production if not an /api/* route
      if (staticRoot && method === 'GET' && !pathname.startsWith('/api/')) {
        const cleanRel = path.normalize(pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, ''));
        let filePath = path.resolve(staticRoot, cleanRel);
        if (!filePath.startsWith(staticRoot) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(staticRoot, 'index.html');
        }
        if (fs.existsSync(filePath)) {
          const ext = path.extname(filePath).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': ext === '.html' || ext === '.js' && filePath.endsWith('sw.js')
              ? 'no-cache'
              : 'public, max-age=3600',
          });
          res.end(fs.readFileSync(filePath));
          return;
        }
      }

      // Health
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          timestamp: new Date().toISOString(),
        });
        return;
      }

      // SSE Realtime Stream
      if (method === 'GET' && pathname === '/api/events') {
        const user = await authenticate(req, url);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        const clientId = crypto.randomUUID();
        hub.addClient({
          id: clientId,
          userId: user.userId,
          householdId: user.householdId,
          res,
        });
        const keepAlive = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            clearInterval(keepAlive);
          }
        }, 20_000);
        req.on('close', () => {
          clearInterval(keepAlive);
          hub.removeClient(clientId);
        });
        return;
      }

      // Auth: Sign up
      if (method === 'POST' && pathname === '/api/auth/signup') {
        const body = await readJsonBody(req);
        const name = assertNonEmptyString(body.name, 'Name', 80);
        const email = validateEmail(body.email);
        const password = assertNonEmptyString(body.password, 'Password', 120);
        if (password.length < 6) {
          throw new ValidationError('Password must be at least 6 characters.');
        }
        const existing = await db.getUserByEmail(email);
        if (existing) {
          throw new ValidationError('An account with this email already exists.', 409);
        }
        const timezone =
          typeof body.timezone === 'string' && body.timezone.trim()
            ? body.timezone.trim()
            : 'Asia/Kolkata';

        const palette = ['#244C3A', '#4D735D', '#3B5E4C', '#6A7F68'];
        const userId = `user_${crypto.randomUUID()}`;
        const userRecord = {
          userId,
          name,
          email,
          passwordHash: hashPassword(password),
          avatarColor: palette[crypto.randomInt(palette.length)],
          householdId: null,
          timezone,
          onboardingCompleted: false,
          reminderPreferences: DEFAULT_REMINDER_PREFS,
          createdAt: new Date().toISOString(),
        };
        await db.createUser(userRecord);
        const pub = toPublicUser(userRecord);
        const token = signToken(userId);
        sendJson(res, 201, { token, snapshot: await buildSnapshot(pub) });
        return;
      }

      // Auth: Login
      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const email = validateEmail(body.email);
        const password = assertNonEmptyString(body.password, 'Password', 120);
        const user = await db.getUserByEmail(email);
        if (!user || !verifyPassword(password, user.passwordHash)) {
          throw new ValidationError('Invalid email or password.', 401);
        }
        const pub = toPublicUser(user);
        const token = signToken(user.userId);
        sendJson(res, 200, { token, snapshot: await buildSnapshot(pub) });
        return;
      }

      // Auth: Demo Quick Login
      if (method === 'POST' && pathname === '/api/auth/demo') {
        const body = await readJsonBody(req);
        const persona = body.persona === 'maya' ? 'maya@nestly.app' : 'akash@nestly.app';
        let user = await db.getUserByEmail(persona);
        if (!user) {
          await db.seedDemoData();
          user = await db.getUserByEmail(persona);
        }
        if (!user) {
          throw new ValidationError('Demo account unavailable.', 500);
        }
        const pub = toPublicUser(user);
        const token = signToken(user.userId);
        sendJson(res, 200, { token, snapshot: await buildSnapshot(pub) });
        return;
      }

      // Demo Reset
      if (method === 'POST' && pathname === '/api/demo/reset') {
        const seed = await db.seedDemoData();
        const user = (await db.getUserById(seed.akashId))!;
        const pub = toPublicUser(user);
        const token = signToken(user.userId);
        hub.broadcastHousehold(seed.householdId, 'sync', { reason: 'demo_reset' });
        sendJson(res, 200, { token, snapshot: await buildSnapshot(pub) });
        return;
      }

      // Protected Routes
      const user = await authenticate(req, url);

      // Snapshot
      if (method === 'GET' && pathname === '/api/snapshot') {
        sendJson(res, 200, await buildSnapshot(user));
        return;
      }

      // Update Profile & Preferences
      if (method === 'PATCH' && pathname === '/api/profile') {
        const body = await readJsonBody(req);
        const patch: Record<string, unknown> = {};
        if (body.name !== undefined) {
          patch.name = assertNonEmptyString(body.name, 'Name', 80);
        }
        if (body.timezone !== undefined) {
          patch.timezone = assertNonEmptyString(body.timezone, 'Timezone', 80);
        }
        if (body.onboardingCompleted !== undefined) {
          patch.onboardingCompleted = Boolean(body.onboardingCompleted);
        }
        if (body.reminderPreferences && typeof body.reminderPreferences === 'object') {
          const rp = body.reminderPreferences as Record<string, unknown>;
          patch.reminderPreferences = {
            ...user.reminderPreferences,
            ...(rp.enabled !== undefined ? { enabled: Boolean(rp.enabled) } : {}),
            ...(typeof rp.leadMinutes === 'number'
              ? { leadMinutes: Math.max(5, Math.min(1440, Math.floor(rp.leadMinutes))) }
              : {}),
            ...(rp.notifyOnAssignment !== undefined
              ? { notifyOnAssignment: Boolean(rp.notifyOnAssignment) }
              : {}),
            ...(rp.notifyOnCompletion !== undefined
              ? { notifyOnCompletion: Boolean(rp.notifyOnCompletion) }
              : {}),
            ...(rp.notifyOnOverdue !== undefined
              ? { notifyOnOverdue: Boolean(rp.notifyOnOverdue) }
              : {}),
            ...(rp.browserPushEnabled !== undefined
              ? { browserPushEnabled: Boolean(rp.browserPushEnabled) }
              : {}),
          };
        }
        const updated = await db.updateUser(user.userId, patch);
        if (!updated) throw new ValidationError('User not found', 404);
        const pub = toPublicUser(updated);
        if (pub.householdId) {
          hub.broadcastHousehold(pub.householdId, 'sync', { reason: 'profile_updated' });
        }
        sendJson(res, 200, { user: pub, snapshot: await buildSnapshot(pub) });
        return;
      }

      // Register FCM Token
      if (method === 'POST' && pathname === '/api/notifications/fcm-token') {
        const body = await readJsonBody(req);
        const token = assertNonEmptyString(body.token, 'FCM token', 500);
        await db.registerFcmToken(user.userId, token, 'web');
        sendJson(res, 200, { ok: true });
        return;
      }

      // Create Household
      if (method === 'POST' && pathname === '/api/households') {
        const body = await readJsonBody(req);
        const householdName = assertNonEmptyString(body.householdName, 'Household name', 80);
        const groupType =
          body.groupType === 'family' || body.groupType === 'event' ? body.groupType : 'couple';
        const householdId = `hh_${crypto.randomUUID()}`;
        const inviteCode = generateInviteCode();
        const now = new Date().toISOString();

        await db.createHousehold({
          householdId,
          householdName,
          createdBy: user.userId,
          members: [user.userId],
          inviteCode,
          groupType,
          createdAt: now,
        });

        const updated = (await db.updateUser(user.userId, {
          householdId,
          onboardingCompleted: true,
        }))!;
        hub.updateClientHousehold(user.userId, householdId);

        await db.addActivity({
          activityId: `act_${crypto.randomUUID()}`,
          householdId,
          userId: user.userId,
          taskId: null,
          action: `${updated.name} created household "${householdName}"`,
          timestamp: now,
        });

        sendJson(res, 201, { snapshot: await buildSnapshot(toPublicUser(updated)) });
        return;
      }

      // Join Household via Invite Code
      if (method === 'POST' && pathname === '/api/households/join') {
        const body = await readJsonBody(req);
        const inviteCode = assertNonEmptyString(body.inviteCode, 'Invite code', 20).toUpperCase();
        const hh = await db.getHouseholdByInviteCode(inviteCode);
        if (!hh) {
          throw new ValidationError('No household found for that invite code.', 404);
        }
        const alreadyMember = hh.members.includes(user.userId);
        await db.addMemberToHousehold(hh.householdId, user.userId);
        const updated = (await db.updateUser(user.userId, {
          householdId: hh.householdId,
          onboardingCompleted: true,
        }))!;
        hub.updateClientHousehold(user.userId, hh.householdId);

        const now = new Date().toISOString();
        if (!alreadyMember) {
          await db.addActivity({
            activityId: `act_${crypto.randomUUID()}`,
            householdId: hh.householdId,
            userId: user.userId,
            taskId: null,
            action: `${updated.name} joined "${hh.householdName}"`,
            timestamp: now,
          });
          for (const memberId of hh.members) {
            if (memberId !== user.userId) {
              await db.addNotification({
                notificationId: `notif_${crypto.randomUUID()}`,
                userId: memberId,
                householdId: hh.householdId,
                taskId: null,
                type: 'member_joined',
                title: 'Partner joined',
                message: `${updated.name} joined ${hh.householdName}.`,
                read: false,
                scheduledAt: now,
                sentAt: now,
                dedupeKey: `joined:${hh.householdId}:${user.userId}`,
              });
            }
          }
          hub.broadcastHousehold(hh.householdId, 'sync', { reason: 'member_joined' });
        }

        sendJson(res, 200, { snapshot: await buildSnapshot(toPublicUser(updated)) });
        return;
      }

      // AI Task Extraction
      if (method === 'POST' && pathname === '/api/ai/extract-task') {
        const body = await readJsonBody(req);
        const message = assertNonEmptyString(body.message, 'Message', 600);
        const timezone =
          typeof body.timezone === 'string' && body.timezone.trim()
            ? body.timezone.trim()
            : user.timezone;
        const members = user.householdId ? await db.getHouseholdMembers(user.householdId) : [user];

        const extracted = await extractTaskWithAI({
          input: message,
          currentUser: user,
          householdMembers: members,
          timezone,
        });

        sendJson(res, 200, extracted);
        return;
      }

      // Create Task
      if (method === 'POST' && pathname === '/api/tasks') {
        const household = await requireHouseholdMember(user);
        const body = await readJsonBody(req);
        const title = assertNonEmptyString(body.title, 'Task title', 160);
        const description =
          typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : '';
        const assignedTo =
          typeof body.assignedTo === 'string' && body.assignedTo.trim()
            ? body.assignedTo.trim()
            : user.userId;

        if (!household.members.includes(assignedTo)) {
          throw new ValidationError('Assignee must be a member of your household.', 403);
        }

        const dueDate = validateDateString(body.dueDate);
        const dueTime = validateTimeString(body.dueTime);
        const priority = validatePriority(body.priority);
        const category = validateCategory(body.category);
        const recurrence = validateRecurrence(body.recurrence);
        const subtasks = validateSubtasks(body.subtasks);
        const sourceMessage =
          typeof body.sourceMessage === 'string' ? body.sourceMessage.trim().slice(0, 600) : undefined;
        const timeLabel =
          typeof body.timeLabel === 'string' && body.timeLabel.trim()
            ? body.timeLabel.trim().slice(0, 40)
            : null;

        const now = new Date().toISOString();
        const taskId = `task_${crypto.randomUUID()}`;
        const task: TaskRecord = {
          taskId,
          householdId: household.householdId,
          title,
          description,
          assignedTo,
          createdBy: user.userId,
          dueDate,
          dueTime,
          timeLabel,
          priority,
          category,
          status: 'pending',
          recurrence,
          subtasks,
          sourceMessage,
          lastNudgedAt: null,
          createdAt: now,
          updatedAt: now,
          completedAt: null,
          completedBy: null,
        };

        await db.insertTask(task);

        const assigneeUser = await db.getUserById(assignedTo);
        const actionText =
          assignedTo === user.userId
            ? `${user.name} created "${task.title}"`
            : `${user.name} assigned "${task.title}" to ${assigneeUser?.name ?? 'partner'}`;

        await db.addActivity({
          activityId: `act_${crypto.randomUUID()}`,
          householdId: household.householdId,
          userId: user.userId,
          taskId,
          action: actionText,
          timestamp: now,
        });

        if (assignedTo !== user.userId && assigneeUser?.reminderPreferences.notifyOnAssignment) {
          await db.addNotification({
            notificationId: `notif_${crypto.randomUUID()}`,
            userId: assignedTo,
            householdId: household.householdId,
            taskId,
            type: 'task_assigned',
            title: 'New task assigned',
            message: `${user.name} assigned "${task.title}" to you.`,
            read: false,
            scheduledAt: now,
            sentAt: now,
            dedupeKey: `assigned:${taskId}:${assignedTo}`,
          });
        }

        await scheduler.runCycle();
        hub.broadcastHousehold(household.householdId, 'sync', {
          reason: 'task_created',
          taskId,
        });

        sendJson(res, 201, { task, snapshot: await buildSnapshot(user) });
        return;
      }

      // Gentle Nudge for a partner's pending/overdue task
      const nudgeMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/nudge$/);
      if (method === 'POST' && nudgeMatch) {
        const household = await requireHouseholdMember(user);
        const taskId = decodeURIComponent(nudgeMatch[1]);
        const existing = await db.getTaskById(taskId);
        if (!existing) {
          throw new ValidationError('Task not found.', 404);
        }
        if (existing.householdId !== household.householdId) {
          throw new ValidationError('Forbidden: task belongs to another household.', 403);
        }
        if (existing.status === 'completed') {
          throw new ValidationError('Completed tasks cannot be nudged.');
        }
        if (existing.assignedTo === user.userId) {
          throw new ValidationError('You can only nudge another household member.');
        }
        if (existing.lastNudgedAt) {
          const elapsedMs = Date.now() - Date.parse(existing.lastNudgedAt);
          if (elapsedMs < 30 * 60_000) {
            const minsLeft = Math.ceil((30 * 60_000 - elapsedMs) / 60_000);
            throw new ValidationError(
              `Already nudged recently. Please wait ${minsLeft} min before nudging again.`,
              429,
            );
          }
        }

        const now = new Date().toISOString();
        const assignee = await db.getUserById(existing.assignedTo);
        await db.updateTask(taskId, { lastNudgedAt: now, updatedAt: now });
        await db.addNotification({
          notificationId: `notif_${crypto.randomUUID()}`,
          userId: existing.assignedTo,
          householdId: household.householdId,
          taskId,
          type: 'reminder_due',
          title: `Gentle reminder from ${user.name}`,
          message: `${user.name} sent a friendly nudge for "${existing.title}".`,
          read: false,
          scheduledAt: now,
          sentAt: now,
          dedupeKey: `nudge:${taskId}:${now}`,
        });
        await db.addActivity({
          activityId: `act_${crypto.randomUUID()}`,
          householdId: household.householdId,
          userId: user.userId,
          taskId,
          action: `${user.name} nudged ${assignee?.name ?? 'partner'} about "${existing.title}"`,
          timestamp: now,
        });
        hub.broadcastHousehold(household.householdId, 'sync', { reason: 'task_nudged', taskId });
        sendJson(res, 200, { ok: true, snapshot: await buildSnapshot(user) });
        return;
      }

      // Task Detail / Update / Delete
      const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
      if (taskMatch) {
        const household = await requireHouseholdMember(user);
        const taskId = decodeURIComponent(taskMatch[1]);
        const existing = await db.getTaskById(taskId);
        if (!existing) {
          throw new ValidationError('Task not found.', 404);
        }
        if (existing.householdId !== household.householdId) {
          throw new ValidationError('Forbidden: task belongs to another household.', 403);
        }

        if (method === 'GET') {
          sendJson(res, 200, { task: existing });
          return;
        }

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const now = new Date().toISOString();
          const patch: Partial<TaskRecord> = { updatedAt: now };

          if (body.title !== undefined) {
            patch.title = assertNonEmptyString(body.title, 'Task title', 160);
          }
          if (body.description !== undefined) {
            patch.description =
              typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : '';
          }
          if (body.assignedTo !== undefined) {
            const nextAssignee = assertNonEmptyString(body.assignedTo, 'Assignee', 80);
            if (!household.members.includes(nextAssignee)) {
              throw new ValidationError('Assignee must belong to your household.', 403);
            }
            patch.assignedTo = nextAssignee;
          }
          if (body.dueDate !== undefined) {
            patch.dueDate = validateDateString(body.dueDate);
          }
          if (body.dueTime !== undefined) {
            patch.dueTime = validateTimeString(body.dueTime);
          }
          if (body.priority !== undefined) {
            patch.priority = validatePriority(body.priority);
          }
          if (body.category !== undefined) {
            patch.category = validateCategory(body.category);
          }
          if (body.recurrence !== undefined) {
            patch.recurrence = validateRecurrence(body.recurrence);
          }
          if (body.subtasks !== undefined) {
            patch.subtasks = validateSubtasks(body.subtasks);
          }

          let nextStatus: TaskStatus = existing.status;
          if (body.status !== undefined) {
            nextStatus = validateStatus(body.status);
            patch.status = nextStatus;
            if (nextStatus === 'completed') {
              patch.completedAt = now;
              patch.completedBy = user.userId;
            } else if (existing.status === 'completed') {
              patch.completedAt = null;
              patch.completedBy = null;
            }
          } else if (
            (body.dueDate !== undefined || body.dueTime !== undefined) &&
            existing.status !== 'completed'
          ) {
            patch.status = 'rescheduled';
            nextStatus = 'rescheduled';
          }

          const updated = (await db.updateTask(taskId, patch))!;

          // Side effects: activity + notifications
          const newAssigneeId = updated.assignedTo;
          if (newAssigneeId !== existing.assignedTo) {
            const target = await db.getUserById(newAssigneeId);
            await db.addActivity({
              activityId: `act_${crypto.randomUUID()}`,
              householdId: household.householdId,
              userId: user.userId,
              taskId,
              action: `${user.name} assigned "${updated.title}" to ${target?.name ?? 'partner'}`,
              timestamp: now,
            });
            if (newAssigneeId !== user.userId && target?.reminderPreferences.notifyOnAssignment) {
              await db.addNotification({
                notificationId: `notif_${crypto.randomUUID()}`,
                userId: newAssigneeId,
                householdId: household.householdId,
                taskId,
                type: 'task_assigned',
                title: 'Task assigned to you',
                message: `${user.name} assigned "${updated.title}" to you.`,
                read: false,
                scheduledAt: now,
                sentAt: now,
                dedupeKey: `reassigned:${taskId}:${newAssigneeId}:${now}`,
              });
            }
          }

          if (nextStatus !== existing.status) {
            if (nextStatus === 'accepted') {
              await db.addActivity({
                activityId: `act_${crypto.randomUUID()}`,
                householdId: household.householdId,
                userId: user.userId,
                taskId,
                action: `${user.name} accepted "${updated.title}"`,
                timestamp: now,
              });
              if (existing.createdBy !== user.userId) {
                await db.addNotification({
                  notificationId: `notif_${crypto.randomUUID()}`,
                  userId: existing.createdBy,
                  householdId: household.householdId,
                  taskId,
                  type: 'task_accepted',
                  title: 'Task accepted',
                  message: `${user.name} accepted "${updated.title}".`,
                  read: false,
                  scheduledAt: now,
                  sentAt: now,
                  dedupeKey: `accepted:${taskId}:${user.userId}`,
                });
              }
            } else if (nextStatus === 'in_progress') {
              await db.addActivity({
                activityId: `act_${crypto.randomUUID()}`,
                householdId: household.householdId,
                userId: user.userId,
                taskId,
                action: `${user.name} started working on "${updated.title}"`,
                timestamp: now,
              });
            } else if (nextStatus === 'completed') {
              await db.addActivity({
                activityId: `act_${crypto.randomUUID()}`,
                householdId: household.householdId,
                userId: user.userId,
                taskId,
                action: `${user.name} completed "${updated.title}"`,
                timestamp: now,
              });
              // Notify creator when completed by someone else
              const creator = await db.getUserById(existing.createdBy);
              if (
                existing.createdBy !== user.userId &&
                creator?.reminderPreferences.notifyOnCompletion
              ) {
                await db.addNotification({
                  notificationId: `notif_${crypto.randomUUID()}`,
                  userId: existing.createdBy,
                  householdId: household.householdId,
                  taskId,
                  type: 'task_completed',
                  title: 'Task completed',
                  message: `${user.name} completed "${updated.title}".`,
                  read: false,
                  scheduledAt: now,
                  sentAt: now,
                  dedupeKey: `completed:${taskId}:${now}`,
                });
              }

              // Spawn next occurrence if recurring
              if (updated.recurrence.frequency !== 'none') {
                const nextDue = computeNextDueDate(updated.dueDate, updated.recurrence);
                if (nextDue) {
                  const nextTaskId = `task_${crypto.randomUUID()}`;
                  await db.insertTask({
                    ...updated,
                    taskId: nextTaskId,
                    dueDate: nextDue,
                    status: 'pending',
                    createdAt: now,
                    updatedAt: now,
                    completedAt: null,
                    completedBy: null,
                  });
                  await db.addActivity({
                    activityId: `act_${crypto.randomUUID()}`,
                    householdId: household.householdId,
                    userId: user.userId,
                    taskId: nextTaskId,
                    action: `Scheduled next ${updated.recurrence.frequency} occurrence of "${updated.title}" for ${nextDue}`,
                    timestamp: now,
                  });
                }
              }
            } else if (nextStatus === 'rescheduled') {
              await db.addActivity({
                activityId: `act_${crypto.randomUUID()}`,
                householdId: household.householdId,
                userId: user.userId,
                taskId,
                action: `${user.name} rescheduled "${updated.title}"${updated.dueDate ? ` to ${updated.dueDate}` : ''}`,
                timestamp: now,
              });
              if (updated.assignedTo !== user.userId) {
                await db.addNotification({
                  notificationId: `notif_${crypto.randomUUID()}`,
                  userId: updated.assignedTo,
                  householdId: household.householdId,
                  taskId,
                  type: 'task_rescheduled',
                  title: 'Task rescheduled',
                  message: `${user.name} updated the schedule for "${updated.title}".`,
                  read: false,
                  scheduledAt: now,
                  sentAt: now,
                  dedupeKey: `rescheduled:${taskId}:${now}`,
                });
              }
            }
          } else if (
            body.dueDate !== undefined ||
            body.dueTime !== undefined ||
            body.title !== undefined
          ) {
            await db.addActivity({
              activityId: `act_${crypto.randomUUID()}`,
              householdId: household.householdId,
              userId: user.userId,
              taskId,
              action: `${user.name} updated "${updated.title}"`,
              timestamp: now,
            });
          }

          hub.broadcastHousehold(household.householdId, 'sync', {
            reason: 'task_updated',
            taskId,
          });
          sendJson(res, 200, { task: updated, snapshot: await buildSnapshot(user) });
          return;
        }

        if (method === 'DELETE') {
          await db.deleteTask(taskId);
          await db.addActivity({
            activityId: `act_${crypto.randomUUID()}`,
            householdId: household.householdId,
            userId: user.userId,
            taskId: null,
            action: `${user.name} deleted "${existing.title}"`,
            timestamp: new Date().toISOString(),
          });
          hub.broadcastHousehold(household.householdId, 'sync', {
            reason: 'task_deleted',
            taskId,
          });
          sendJson(res, 200, { ok: true, snapshot: await buildSnapshot(user) });
          return;
        }
      }

      // Mark notification(s) read
      if (method === 'POST' && pathname === '/api/notifications/read-all') {
        await db.markAllNotificationsRead(user.userId);
        hub.broadcastUser(user.userId, 'sync', { reason: 'notifications_read' });
        sendJson(res, 200, { snapshot: await buildSnapshot(user) });
        return;
      }

      const notifMatch = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
      if (method === 'POST' && notifMatch) {
        const notifId = decodeURIComponent(notifMatch[1]);
        await db.markNotificationRead(notifId, user.userId);
        hub.broadcastUser(user.userId, 'sync', { reason: 'notification_read' });
        sendJson(res, 200, { snapshot: await buildSnapshot(user) });
        return;
      }

      // Manual scheduler trigger (useful for testing & verification)
      if (method === 'POST' && pathname === '/api/scheduler/run') {
        const result = await scheduler.runCycle();
        sendJson(res, 200, { ...result, snapshot: await buildSnapshot(user) });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendJson(res, err.status, { error: err.message });
        return;
      }
      console.error('[Nestly Server Error]', err);
      sendJson(res, 500, { error: 'Internal server error' });
    }
  };

  const server = http.createServer(handleRequest);

  async function inject<T = unknown>(opts: {
    method?: string;
    path: string;
    token?: string;
    body?: unknown;
  }): Promise<{ status: number; data: T }> {
    const rawBody = opts.body !== undefined ? JSON.stringify(opts.body) : '';
    const req = Readable.from(rawBody ? [Buffer.from(rawBody, 'utf8')] : []) as unknown as IncomingMessage;
    req.url = opts.path;
    req.method = opts.method || 'GET';
    req.headers = {
      host: 'localhost',
      ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    };

    let statusCode = 200;
    const chunks: Buffer[] = [];
    let resolved = false;

    return new Promise((resolve) => {
      const mockRes = {
        setHeader: () => mockRes,
        writeHead: (code: number) => {
          statusCode = code;
          return mockRes;
        },
        write: (chunk: string | Buffer) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          return true;
        },
        end: (chunk?: string | Buffer) => {
          if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          if (!resolved) {
            resolved = true;
            const text = Buffer.concat(chunks).toString('utf8');
            resolve({ status: statusCode, data: (text ? JSON.parse(text) : {}) as T });
          }
          return mockRes;
        },
      } as unknown as ServerResponse;

      handleRequest(req, mockRes);
    });
  }

  return { server, scheduler, hub, inject };
}
