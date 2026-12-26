import crypto from 'node:crypto';
import type {
  AIExtractedTask,
  AIExtractionResult,
  PublicUser,
  RecurrenceRule,
  SubtaskItem,
  TaskCategory,
  TaskPriority,
} from './types.ts';

interface ExtractTaskContext {
  input: string;
  currentUser: PublicUser;
  householdMembers: PublicUser[];
  timezone: string;
  now?: Date;
}

const SINGLE_TASK_PROPERTIES = {
  task_title: { type: 'STRING', description: 'Short actionable task title.' },
  description: { type: 'STRING', description: 'Helpful 1-sentence description.' },
  due_date: {
    type: 'STRING',
    nullable: true,
    description: 'YYYY-MM-DD in user local timezone, or null if not specified or ambiguous.',
  },
  due_time: {
    type: 'STRING',
    nullable: true,
    description: 'HH:mm 24-hour time, or null if only vague period like evening/tonight or omitted.',
  },
  assignee: {
    type: 'STRING',
    nullable: true,
    description: 'Matched household member name, or mentioned person name, or null.',
  },
  priority: {
    type: 'STRING',
    enum: ['low', 'medium', 'high', 'urgent'],
  },
  category: {
    type: 'STRING',
    enum: ['bills', 'groceries', 'medicine', 'appointments', 'travel', 'household', 'general'],
  },
  recurrence_frequency: {
    type: 'STRING',
    enum: ['none', 'daily', 'weekly', 'monthly', 'custom'],
  },
  recurrence_interval: { type: 'INTEGER', nullable: true },
  recurrence_label: { type: 'STRING', nullable: true },
  subtasks: {
    type: 'ARRAY',
    items: { type: 'STRING' },
    nullable: true,
    description: 'Optional checklist items if the message lists multiple items to buy or pack.',
  },
  clarification_needed: {
    type: 'STRING',
    nullable: true,
    description:
      'A concise question to the user ONLY if time/date/assignee is ambiguous or missing; null if clear.',
  },
};

const GEMINI_BATCH_SCHEMA = {
  type: 'OBJECT',
  properties: {
    tasks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: SINGLE_TASK_PROPERTIES,
        required: ['task_title', 'description', 'priority', 'category', 'recurrence_frequency'],
      },
    },
  },
  required: ['tasks'],
};

function getLocalDateParts(now: Date, timezone: string): {
  ymd: string;
  weekdayIndex: number;
  weekdayName: string;
  localIso: string;
} {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      weekday: 'long',
    });
    const parts = fmt.formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const ymd = `${get('year')}-${get('month')}-${get('day')}`;
    const weekdayName = get('weekday');
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const weekdayIndex = Math.max(
      0,
      days.findIndex((d) => d.toLowerCase() === weekdayName.toLowerCase()),
    );
    return {
      ymd,
      weekdayIndex,
      weekdayName,
      localIso: `${ymd} ${get('hour')}:${get('minute')} (${timezone})`,
    };
  } catch {
    const ymd = now.toISOString().slice(0, 10);
    return {
      ymd,
      weekdayIndex: now.getUTCDay(),
      weekdayName: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
        now.getUTCDay()
      ],
      localIso: now.toISOString(),
    };
  }
}

function addDaysToYmd(ymd: string, daysToAdd: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + daysToAdd);
  return d.toISOString().slice(0, 10);
}

function matchMemberByName(candidate: string | null, members: PublicUser[]): PublicUser | null {
  if (!candidate) return null;
  const q = candidate.trim().toLowerCase();
  if (!q) return null;
  return (
    members.find((m) => m.name.toLowerCase() === q) ||
    members.find((m) => m.name.toLowerCase().startsWith(q)) ||
    null
  );
}

export async function extractTaskWithAI(ctx: ExtractTaskContext): Promise<AIExtractionResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const now = ctx.now ?? new Date();
  const local = getLocalDateParts(now, ctx.timezone || ctx.currentUser.timezone || 'UTC');

  if (apiKey) {
    try {
      const geminiResult = await callGeminiApi({
        apiKey,
        model,
        input: ctx.input,
        currentUser: ctx.currentUser,
        members: ctx.householdMembers,
        local,
      });
      if (geminiResult) {
        return geminiResult;
      }
    } catch (err) {
      console.warn('[Nestly AI] Gemini API call failed, falling back to local parser:', err);
    }
  }

  return parseBatchLocally({
    input: ctx.input,
    currentUser: ctx.currentUser,
    members: ctx.householdMembers,
    local,
  });
}

async function callGeminiApi(params: {
  apiKey: string;
  model: string;
  input: string;
  currentUser: PublicUser;
  members: PublicUser[];
  local: { ymd: string; weekdayIndex: number; weekdayName: string; localIso: string };
}): Promise<AIExtractionResult | null> {
  const memberList = params.members.map((m) => `- ${m.name} (id: ${m.userId})`).join('\n');

  const systemPrompt = `You are Nestly's task extraction assistant for families and couples.
Convert a conversational message (or pasted chat snippet) into 1 or more structured tasks in JSON under { "tasks": [...] }.

Context:
- Current local date/time: ${params.local.localIso} (${params.local.weekdayName}, ${params.local.ymd})
- Current user: ${params.currentUser.name} (id: ${params.currentUser.userId})
- Household members:
${memberList}

Rules:
1. If the message contains multiple distinct responsibilities (e.g., "pay wifi bill and buy milk tomorrow"), split them into separate task objects inside "tasks". If it lists items for one shopping/packing trip (e.g. "Buy groceries: milk, eggs, bread"), keep it as one task and populate "subtasks".
2. Resolve relative dates ("today", "tomorrow", "this evening", "tonight", "by Friday", "next Monday") into YYYY-MM-DD using the current local date (${params.local.ymd}).
3. Never silently invent missing specifics. If the user says "tonight", "this evening", "this morning", or "next week" without a concrete clock time or exact day, keep due_time (or due_date) null and set clarification_needed to a friendly, specific question.
4. If an assignee is explicitly named (e.g., "Remind Maya..." or "Ask Rahul..."), set assignee to that name. If they are not in the household members list, keep assignee as that name AND set clarification_needed asking who in the household should handle it. If no one is mentioned, default assignee to ${params.currentUser.name}.
5. Keep task_title concise and imperative.`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model,
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: params.input }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: GEMINI_BATCH_SCHEMA,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gemini HTTP ${response.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) return null;

  const root = JSON.parse(rawText) as { tasks?: Array<Record<string, unknown>> };
  const rawList = Array.isArray(root.tasks) ? root.tasks : [];
  const mapped: AIExtractedTask[] = [];

  for (const parsed of rawList) {
    if (typeof parsed.task_title !== 'string' || !parsed.task_title.trim()) continue;

    const rawAssignee =
      typeof parsed.assignee === 'string' && parsed.assignee.trim()
        ? parsed.assignee.trim()
        : params.currentUser.name;
    const matchedMember = matchMemberByName(rawAssignee, params.members);

    let clarification =
      typeof parsed.clarification_needed === 'string' && parsed.clarification_needed.trim()
        ? parsed.clarification_needed.trim()
        : null;

    const clarificationFields: AIExtractedTask['clarification_fields'] = [];
    if (!matchedMember && rawAssignee !== params.currentUser.name) {
      clarification =
        clarification ||
        `"${rawAssignee}" isn't in your household yet. Which household member should be assigned?`;
      clarificationFields.push('assignee');
    }

    const dueDate =
      typeof parsed.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.due_date)
        ? parsed.due_date
        : null;
    const dueTime =
      typeof parsed.due_time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(parsed.due_time)
        ? parsed.due_time
        : null;

    if (!dueDate) clarificationFields.push('due_date');
    if (clarification && !dueTime) clarificationFields.push('due_time');

    const recurrence: RecurrenceRule = {
      frequency: (parsed.recurrence_frequency as RecurrenceRule['frequency']) || 'none',
      interval:
        typeof parsed.recurrence_interval === 'number' ? parsed.recurrence_interval : undefined,
      customLabel:
        typeof parsed.recurrence_label === 'string' ? parsed.recurrence_label : undefined,
    };

    const subtasks: SubtaskItem[] = Array.isArray(parsed.subtasks)
      ? parsed.subtasks
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .slice(0, 15)
          .map((s) => ({ id: `sub_${crypto.randomUUID()}`, text: s.trim(), done: false }))
      : [];

    mapped.push({
      task_title: parsed.task_title.trim(),
      description:
        typeof parsed.description === 'string' && parsed.description.trim()
          ? parsed.description.trim()
          : `${parsed.task_title.trim()}.`,
      due_date: dueDate,
      due_time: dueTime,
      assignee: matchedMember ? matchedMember.name : rawAssignee,
      assignee_user_id: matchedMember ? matchedMember.userId : null,
      priority: (parsed.priority as TaskPriority) || 'medium',
      category: (parsed.category as TaskCategory) || 'general',
      recurrence,
      subtasks,
      clarification_needed: clarification,
      clarification_fields: clarificationFields.length ? clarificationFields : undefined,
      confidence: 0.94,
      engine: 'gemini',
    });
  }

  if (mapped.length === 0) return null;
  return { ...mapped[0], tasks: mapped };
}

function splitChatSnippet(input: string): string[] {
  // Split multi-line messages or compound clauses starting with action verbs
  const lines = input
    .split(/\n+|;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const verbSplit =
    /(?:,\s*and\s+|\s+and\s+|,\s+)(?=(?:remind|ask|tell|pay|buy|book|schedule|pick\s+up|collect|call|clean|check|order|send|grab|get|fix|renew|cancel)\b)/i;

  const chunks: string[] = [];
  for (const line of lines) {
    // Don't split after a colon checklist like "Buy groceries: milk, eggs, and bread"
    if (line.includes(':')) {
      chunks.push(line);
      continue;
    }
    const parts = line
      .split(verbSplit)
      .map((p) => p.trim())
      .filter((p) => p.length > 2);
    chunks.push(...(parts.length > 0 ? parts : [line]));
  }
  return chunks.slice(0, 6);
}

export function parseBatchLocally(params: {
  input: string;
  currentUser: PublicUser;
  members: PublicUser[];
  local: { ymd: string; weekdayIndex: number; weekdayName: string };
}): AIExtractionResult {
  const segments = splitChatSnippet(params.input);
  const parsedTasks = segments.map((segment) =>
    parseTaskLocally({
      input: segment,
      currentUser: params.currentUser,
      members: params.members,
      local: params.local,
    }),
  );
  return { ...parsedTasks[0], tasks: parsedTasks };
}

export function parseTaskLocally(params: {
  input: string;
  currentUser: PublicUser;
  members: PublicUser[];
  local: { ymd: string; weekdayIndex: number; weekdayName: string };
}): AIExtractedTask {
  let raw = params.input.trim();
  let subtasks: SubtaskItem[] = [];

  // Extract inline checklist items after colon, e.g. "Buy groceries: milk, eggs, bread"
  const colonIdx = raw.indexOf(':');
  if (colonIdx > 2 && colonIdx < raw.length - 2) {
    const afterColon = raw.slice(colonIdx + 1).trim();
    if (afterColon.includes(',')) {
      subtasks = afterColon
        .split(/,\s*(?:and\s+)?|\s+and\s+/i)
        .map((s) => s.replace(/\.$/, '').trim())
        .filter((s) => s.length > 0 && s.length <= 80)
        .slice(0, 15)
        .map((s) => ({ id: `sub_${crypto.randomUUID()}`, text: s, done: false }));
      raw = raw.slice(0, colonIdx).trim();
    }
  }

  const lower = raw.toLowerCase();
  const clarifications: string[] = [];
  const clarificationFields: Array<'due_date' | 'due_time' | 'assignee' | 'title'> = [];

  // 1. Extract assignee
  let assigneeName: string = params.currentUser.name;
  let assigneeUser: PublicUser | null = params.currentUser;

  const remindMatch = raw.match(/\b(?:remind|ask|tell|assign(?:\s+to)?)\s+([A-Z][a-z]+)\s+to\s+/i);
  const forAssigneeMatch = raw.match(/\b(?:for|to)\s+([A-Z][a-z]+)\b/);
  let mentionedName: string | null = null;
  if (remindMatch?.[1]) {
    mentionedName = remindMatch[1];
  } else {
    for (const m of params.members) {
      const re = new RegExp(`\\b${m.name}\\b`, 'i');
      if (re.test(raw)) {
        mentionedName = m.name;
        break;
      }
    }
    if (!mentionedName && forAssigneeMatch?.[1]) {
      const candidate = forAssigneeMatch[1];
      if (!['Mom', 'Dad', 'Home', 'Work', 'Today', 'Tomorrow'].includes(candidate)) {
        mentionedName = candidate;
      }
    }
  }

  if (mentionedName) {
    const matched = matchMemberByName(mentionedName, params.members);
    if (matched) {
      assigneeName = matched.name;
      assigneeUser = matched;
    } else {
      assigneeName = mentionedName;
      assigneeUser = null;
      clarifications.push(
        `"${mentionedName}" isn't in your household yet. Should I assign this to you or another member?`,
      );
      clarificationFields.push('assignee');
    }
  }

  // 2. Extract due date
  let dueDate: string | null = null;
  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

  if (/\btoday\b|\btonight\b|\bthis evening\b|\bthis morning\b|\bthis afternoon\b/i.test(lower)) {
    dueDate = params.local.ymd;
  } else if (/\btomorrow\b/i.test(lower)) {
    dueDate = addDaysToYmd(params.local.ymd, 1);
  } else if (/\bnext week\b/i.test(lower)) {
    dueDate = null;
    clarifications.push('Which exact day next week should this be scheduled for?');
    clarificationFields.push('due_date');
  } else {
    const inDays = lower.match(/\bin\s+(\d+)\s+days?\b/);
    if (inDays) {
      dueDate = addDaysToYmd(params.local.ymd, Number(inDays[1]));
    } else {
      for (let i = 0; i < weekdays.length; i++) {
        const wd = weekdays[i];
        if (new RegExp(`\\b(?:by|on|this|next|every)?\\s*${wd}\\b`, 'i').test(lower)) {
          let delta = (i - params.local.weekdayIndex + 7) % 7;
          if (delta === 0) delta = 7;
          if (new RegExp(`\\bnext\\s+${wd}\\b`, 'i').test(lower) && delta < 7) {
            delta += 7;
          }
          dueDate = addDaysToYmd(params.local.ymd, delta);
          break;
        }
      }
    }
  }

  // 3. Extract due time
  let dueTime: string | null = null;
  const timeMatch = lower.match(/\b(?:at|by|around)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  const time24Match = lower.match(/\b(?:at|by)\s*([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const min = Number(timeMatch[2] ?? '0');
    const meridiem = timeMatch[3];
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    dueTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  } else if (time24Match) {
    dueTime = `${String(Number(time24Match[1])).padStart(2, '0')}:${time24Match[2]}`;
  } else if (/\b(tonight|this evening|evening)\b/i.test(lower)) {
    clarifications.push('What exact time this evening should the reminder trigger? (e.g., 7:30 PM)');
    clarificationFields.push('due_time');
  } else if (/\b(morning|this morning)\b/i.test(lower)) {
    clarifications.push('What exact time in the morning should this be set for?');
    clarificationFields.push('due_time');
  }

  // 4. Recurrence
  const recurrence: RecurrenceRule = { frequency: 'none' };
  if (/\bevery\s+day\b|\bdaily\b/i.test(lower)) {
    recurrence.frequency = 'daily';
    recurrence.interval = 1;
    if (!dueDate) dueDate = params.local.ymd;
  } else if (/\bevery\s+month\b|\bmonthly\b/i.test(lower)) {
    recurrence.frequency = 'monthly';
    recurrence.interval = 1;
    if (!dueDate) dueDate = addDaysToYmd(params.local.ymd, 1);
  } else if (/\bevery\s+week\b|\bweekly\b/i.test(lower)) {
    recurrence.frequency = 'weekly';
    recurrence.interval = 1;
    if (!dueDate) dueDate = addDaysToYmd(params.local.ymd, 7);
  } else {
    for (let i = 0; i < weekdays.length; i++) {
      if (new RegExp(`\\bevery\\s+${weekdays[i]}\\b`, 'i').test(lower)) {
        recurrence.frequency = 'weekly';
        recurrence.interval = 1;
        recurrence.dayOfWeek = i;
        break;
      }
    }
  }

  if (!dueDate && !clarificationFields.includes('due_date')) {
    clarifications.push('When is this task due? Pick a date if you want a reminder.');
    clarificationFields.push('due_date');
  }

  // 5. Category & Priority
  let category: TaskCategory = 'general';
  if (/\bbill|rent|electricity|water|wifi|internet|tax|insurance|emi\b/i.test(lower)) {
    category = 'bills';
  } else if (/\bgrocer|milk|vegetable|fruit|bread|supermarket|eggs\b/i.test(lower)) {
    category = 'groceries';
  } else if (/\bmedicine|pharmacy|tablet|pill|prescription|vitamin\b/i.test(lower)) {
    category = 'medicine';
  } else if (/\bdoctor|dentist|appointment|clinic|checkup|hospital\b/i.test(lower)) {
    category = 'appointments';
  } else if (/\btrain|flight|ticket|hotel|cab|airport|trip|passport\b/i.test(lower)) {
    category = 'travel';
  } else if (/\bclean|laundry|repair|plumber|trash|wash|kitchen\b/i.test(lower)) {
    category = 'household';
  }

  let priority: TaskPriority = 'medium';
  if (/\burgent|asap|immediately|critical|emergency\b/i.test(lower)) {
    priority = 'urgent';
  } else if (/\bimportant|high priority|must|medicine|bill|rent\b/i.test(lower)) {
    priority = category === 'bills' || category === 'medicine' ? 'high' : 'medium';
  } else if (/\bwhenever|low priority|sometime\b/i.test(lower)) {
    priority = 'low';
  }

  // 6. Clean task title
  let title = raw
    .replace(/^(?:please\s+)?(?:remind|ask|tell)\s+[a-z]+\s+to\s+/i, '')
    .replace(/^(?:don'?t\s+forget\s+to\s+|remember\s+to\s+)/i, '')
    .replace(
      /\b(?:today|tomorrow|tonight|this evening|this morning|this afternoon|next week)\b/gi,
      '',
    )
    .replace(
      /\b(?:by|on|at|around|before|every)?\s*(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi,
      '',
    )
    .replace(/\b(?:every\s+(?:day|week|month)|daily|weekly|monthly)\b/gi, '')
    .replace(/\b(?:at|by|around)?\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi, '')
    .replace(/\b(?:at|by)\s*(?:[01]?\d|2[0-3]):[0-5]\d\b/gi, '')
    .replace(/\bin\s+\d+\s+days?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.\-]+|[\s,.\-]+$/g, '');

  if (!title) {
    title = raw.slice(0, 60);
  }
  title = title.charAt(0).toUpperCase() + title.slice(1);

  return {
    task_title: title,
    description: params.input.trim().endsWith('.') ? params.input.trim() : `${params.input.trim()}.`,
    due_date: dueDate,
    due_time: dueTime,
    assignee: assigneeName,
    assignee_user_id: assigneeUser ? assigneeUser.userId : null,
    priority,
    category,
    recurrence,
    subtasks,
    clarification_needed: clarifications.length > 0 ? clarifications[0] : null,
    clarification_fields: clarificationFields.length > 0 ? clarificationFields : undefined,
    confidence: 0.84,
    engine: 'local-parser',
  };
}
