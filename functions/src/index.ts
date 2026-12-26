import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { defineSecret } from 'firebase-functions/params';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

initializeApp();
const db = getFirestore();
const geminiApiKey = defineSecret('GEMINI_API_KEY');

async function dispatchFcmToUser(userId: string, title: string, body: string, taskId?: string | null) {
  const tokenSnap = await db.collection('users').doc(userId).collection('fcmTokens').get();
  const tokens = tokenSnap.docs.map((d) => String(d.data().token)).filter(Boolean);
  if (tokens.length === 0) return;

  await getMessaging().sendEachForMulticast({
    tokens,
    notification: { title, body },
    data: taskId ? { taskId } : {},
  });
}

async function createDedupedNotification(params: {
  dedupeKey: string;
  userId: string;
  householdId: string;
  taskId: string | null;
  type: string;
  title: string;
  message: string;
  scheduledAt: string;
}) {
  const docRef = db.collection('notifications').doc(params.dedupeKey);
  const existing = await docRef.get();
  if (existing.exists) return false;

  const now = new Date().toISOString();
  await docRef.set({
    notificationId: params.dedupeKey,
    userId: params.userId,
    householdId: params.householdId,
    taskId: params.taskId,
    type: params.type,
    title: params.title,
    message: params.message,
    read: false,
    scheduledAt: params.scheduledAt,
    sentAt: now,
  });

  await dispatchFcmToUser(params.userId, params.title, params.message, params.taskId);
  return true;
}

export const extractTaskWithGemini = onCall(
  { secrets: [geminiApiKey], cors: true },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in to extract tasks.');
    }
    const message = String(request.data?.message || '').trim();
    const timezone = String(request.data?.timezone || 'UTC').trim();
    if (!message) {
      throw new HttpsError('invalid-argument', 'Message is required.');
    }

    const userSnap = await db.collection('users').doc(request.auth.uid).get();
    const userData = userSnap.data();
    const householdId = userData?.householdId as string | undefined;
    let members: Array<{ userId: string; name: string }> = [
      { userId: request.auth.uid, name: String(userData?.name || 'Me') },
    ];
    if (householdId) {
      const membersSnap = await db
        .collection('users')
        .where('householdId', '==', householdId)
        .get();
      members = membersSnap.docs.map((d) => ({
        userId: d.id,
        name: String(d.data().name || 'Member'),
      }));
    }

    const now = new Date();
    const todayYmd = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
    const systemPrompt = `Extract a structured household task from natural language. Current local date: ${todayYmd} (${timezone}). Current user: ${userData?.name || 'Me'}. Household members: ${members.map((m) => m.name).join(', ')}. Never invent missing specifics; set clarification_needed if date, time, or assignee is ambiguous.`;

    const key = geminiApiKey.value();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: message }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      },
    );

    if (!res.ok) {
      throw new HttpsError('internal', 'Gemini API request failed.');
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new HttpsError('internal', 'Empty response from Gemini.');
    }
    return JSON.parse(text);
  },
);

export const onTaskWrite = onDocumentWritten('tasks/{taskId}', async (event) => {
  const before = event.data?.before?.data();
  const after = event.data?.after?.data();
  if (!after) return;

  const taskId = event.params.taskId;
  const householdId = String(after.householdId);
  const assignedTo = String(after.assignedTo);
  const createdBy = String(after.createdBy);
  const title = String(after.title);

  // New assignment or reassignment
  if ((!before || before.assignedTo !== assignedTo) && assignedTo !== createdBy) {
    const creatorSnap = await db.collection('users').doc(createdBy).get();
    const creatorName = String(creatorSnap.data()?.name || 'Your partner');
    await createDedupedNotification({
      dedupeKey: `assigned_${taskId}_${assignedTo}`,
      userId: assignedTo,
      householdId,
      taskId,
      type: 'task_assigned',
      title: 'New task assigned',
      message: `${creatorName} assigned "${title}" to you.`,
      scheduledAt: new Date().toISOString(),
    });
  }

  // Completion notification to creator
  if (before && before.status !== 'completed' && after.status === 'completed') {
    const completerId = String(after.completedBy || assignedTo);
    if (createdBy !== completerId) {
      const completerSnap = await db.collection('users').doc(completerId).get();
      const completerName = String(completerSnap.data()?.name || 'Your partner');
      await createDedupedNotification({
        dedupeKey: `completed_${taskId}_${after.completedAt || Date.now()}`,
        userId: createdBy,
        householdId,
        taskId,
        type: 'task_completed',
        title: 'Task completed',
        message: `${completerName} completed "${title}".`,
        scheduledAt: new Date().toISOString(),
      });
    }
  }
});

export const scheduledReminders = onSchedule('every 5 minutes', async () => {
  const nowMs = Date.now();
  const activeSnap = await db.collection('tasks').where('status', '!=', 'completed').get();

  for (const docSnap of activeSnap.docs) {
    const task = docSnap.data();
    if (!task.dueDate) continue;
    const assigneeSnap = await db.collection('users').doc(String(task.assignedTo)).get();
    const assignee = assigneeSnap.data();
    if (!assignee) continue;

    const leadMinutes = Number(assignee.reminderPreferences?.leadMinutes ?? 30);
    const dueIso = `${task.dueDate}T${task.dueTime || '23:59'}:00Z`;
    const dueMs = Date.parse(dueIso);
    if (Number.isNaN(dueMs)) continue;

    if (
      assignee.reminderPreferences?.enabled !== false &&
      nowMs >= dueMs - leadMinutes * 60_000 &&
      nowMs < dueMs
    ) {
      await createDedupedNotification({
        dedupeKey: `reminder_${docSnap.id}_${task.dueDate}_${task.dueTime || 'eod'}`,
        userId: String(task.assignedTo),
        householdId: String(task.householdId),
        taskId: docSnap.id,
        type: 'reminder_due',
        title: 'Upcoming reminder',
        message: `"${task.title}" is due soon.`,
        scheduledAt: new Date(dueMs - leadMinutes * 60_000).toISOString(),
      });
    }

    if (nowMs > dueMs && task.status !== 'overdue') {
      await docSnap.ref.update({
        status: 'overdue',
        updatedAt: new Date(nowMs).toISOString(),
      });
      await createDedupedNotification({
        dedupeKey: `overdue_${docSnap.id}_${task.dueDate}`,
        userId: String(task.assignedTo),
        householdId: String(task.householdId),
        taskId: docSnap.id,
        type: 'task_overdue',
        title: 'Task overdue',
        message: `"${task.title}" is past its deadline.`,
        scheduledAt: new Date(dueMs).toISOString(),
      });
    }
  }
});
