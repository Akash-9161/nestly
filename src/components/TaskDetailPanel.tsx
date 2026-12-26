import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Edit3,
  Loader2,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { UpdateTaskPayload } from '../services/dataClient';
import type {
  RecurrenceFrequency,
  SubtaskItem,
  Task,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  UserProfile,
} from '../types/nestly';
import {
  CATEGORY_LABELS,
  PRIORITY_META,
  STATUS_META,
  formatDueDate,
  formatDueTime,
  formatRecurrence,
  formatRelativeTime,
  getTodayYmd,
} from '../utils/formatters';

interface TaskDetailPanelProps {
  task: Task;
  members: UserProfile[];
  currentUserId: string;
  timezone?: string;
  onUpdate: (taskId: string, patch: UpdateTaskPayload) => Promise<void>;
  onDelete: (taskId: string) => Promise<void>;
  onNudge: (taskId: string) => Promise<void>;
  onClose: () => void;
}

function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const TaskDetailPanel: React.FC<TaskDetailPanelProps> = ({
  task,
  members,
  currentUserId,
  timezone,
  onUpdate,
  onDelete,
  onNudge,
  onClose,
}) => {
  const [editing, setEditing] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newItemText, setNewItemText] = useState('');

  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [assignedTo, setAssignedTo] = useState(task.assignedTo);
  const [dueDate, setDueDate] = useState(task.dueDate || '');
  const [dueTime, setDueTime] = useState(task.dueTime || '');
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [category, setCategory] = useState<TaskCategory>(task.category);
  const [recurrenceFreq, setRecurrenceFreq] = useState<RecurrenceFrequency>(
    task.recurrence?.frequency || 'none',
  );

  useEffect(() => {
    setTitle(task.title);
    setDescription(task.description);
    setAssignedTo(task.assignedTo);
    setDueDate(task.dueDate || '');
    setDueTime(task.dueTime || '');
    setPriority(task.priority);
    setCategory(task.category);
    setRecurrenceFreq(task.recurrence?.frequency || 'none');
    setEditing(false);
    setRescheduling(false);
    setConfirmDelete(false);
    setNewItemText('');
  }, [task]);

  const assignee = members.find((m) => m.userId === task.assignedTo);
  const creator = members.find((m) => m.userId === task.createdBy);
  const completer = task.completedBy ? members.find((m) => m.userId === task.completedBy) : null;
  const statusMeta = STATUS_META[task.status];
  const recurrenceLabel = formatRecurrence(task.recurrence);
  const subtasks: SubtaskItem[] = task.subtasks || [];

  const runAction = async (patch: UpdateTaskPayload) => {
    setBusy(true);
    try {
      await onUpdate(task.taskId, patch);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSnooze = async (preset: '1h' | 'tonight' | 'tomorrow' | 'weekend') => {
    const today = getTodayYmd(timezone);
    if (preset === '1h') {
      const now = new Date(Date.now() + 60 * 60_000);
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      await runAction({ dueDate: today, dueTime: `${hh}:${mm}`, status: 'rescheduled' });
    } else if (preset === 'tonight') {
      await runAction({ dueDate: today, dueTime: '19:00', status: 'rescheduled' });
    } else if (preset === 'tomorrow') {
      await runAction({ dueDate: addDaysYmd(today, 1), dueTime: '09:00', status: 'rescheduled' });
    } else {
      const d = new Date(`${today}T00:00:00Z`);
      const day = d.getUTCDay();
      const daysUntilSat = (6 - day + 7) % 7 || 7;
      await runAction({
        dueDate: addDaysYmd(today, daysUntilSat),
        dueTime: '10:00',
        status: 'rescheduled',
      });
    }
  };

  const handleToggleSubtask = async (subId: string) => {
    const next = subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
    await runAction({ subtasks: next });
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = newItemText.trim();
    if (!text) return;
    const next: SubtaskItem[] = [
      ...subtasks,
      { id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text, done: false },
    ];
    setNewItemText('');
    await runAction({ subtasks: next });
  };

  const handleRemoveSubtask = async (subId: string) => {
    await runAction({ subtasks: subtasks.filter((s) => s.id !== subId) });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction({
      title: title.trim(),
      description: description.trim(),
      assignedTo,
      dueDate: dueDate || null,
      dueTime: dueTime || null,
      priority,
      category,
      recurrence:
        recurrenceFreq === 'none'
          ? { frequency: 'none' }
          : { frequency: recurrenceFreq, interval: 1 },
    });
    setEditing(false);
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction({
      dueDate: dueDate || null,
      dueTime: dueTime || null,
      status: 'rescheduled',
    });
    setRescheduling(false);
  };

  return (
    <div className="h-full flex flex-col bg-white border-l border-[#E4E6DF]">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#ECEEE8] flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${statusMeta.badgeClass}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
          {statusMeta.label}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setEditing((v) => !v);
              setRescheduling(false);
            }}
            aria-label="Edit task"
            className="p-2 rounded-lg text-[#616961] hover:bg-[#F4F5F0] hover:text-[#242824]"
          >
            <Edit3 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete((v) => !v)}
            aria-label="Delete task"
            className="p-2 rounded-lg text-[#616961] hover:bg-rose-50 hover:text-rose-700"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task details"
            className="p-2 rounded-lg text-[#616961] hover:bg-[#F4F5F0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {confirmDelete && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 flex items-center justify-between gap-3">
            <span className="text-xs text-rose-900 font-medium">Delete this shared task?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-1 rounded-lg bg-white text-xs border border-rose-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await onDelete(task.taskId);
                  onClose();
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-700 text-white text-xs font-medium"
              >
                Delete
              </button>
            </div>
          </div>
        )}

        {editing ? (
          <form onSubmit={handleSaveEdit} className="space-y-3.5">
            <div>
              <label className="block text-[11px] font-medium text-[#454D45] mb-1">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                Description
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                  Assignee
                </label>
                <select
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] text-xs bg-white"
                >
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] text-xs bg-white"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                  Due date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                  Due time
                </label>
                <input
                  type="time"
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TaskCategory)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] text-xs bg-white"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                  Repeat
                </label>
                <select
                  value={recurrenceFreq}
                  onChange={(e) => setRecurrenceFreq(e.target.value as RecurrenceFrequency)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] text-xs bg-white"
                >
                  <option value="none">One-time</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-3.5 py-2 rounded-xl border border-[#D8DCD3] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-[#244C3A] text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save changes
              </button>
            </div>
          </form>
        ) : (
          <>
            <div>
              <h2 className="text-lg font-semibold text-[#242824] leading-snug">{task.title}</h2>
              {task.description && (
                <p className="mt-2 text-sm text-[#4D554D] leading-relaxed">{task.description}</p>
              )}
              {task.sourceMessage && (
                <div className="mt-3 rounded-xl bg-[#F8F8F4] border border-[#E4E6DF] px-3 py-2 text-xs text-[#616961]">
                  From message: <span className="italic">“{task.sourceMessage}”</span>
                </div>
              )}
            </div>

            {/* Workflow action bar */}
            <div className="flex flex-wrap gap-2">
              {task.status !== 'completed' && (
                <>
                  {task.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runAction({ status: 'accepted' })}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#244C3A] text-white text-xs font-medium hover:bg-[#1D3E2F]"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Accept task
                    </button>
                  )}
                  {(task.status === 'pending' ||
                    task.status === 'accepted' ||
                    task.status === 'rescheduled' ||
                    task.status === 'overdue') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runAction({ status: 'in_progress' })}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4F5F0] text-[#242824] text-xs font-medium hover:bg-[#E7EAE2]"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Start
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction({ status: 'completed' })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark completed
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRescheduling((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8DCD3] text-xs font-medium hover:border-[#244C3A]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reschedule
                  </button>
                  {task.assignedTo !== currentUserId && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onNudge(task.taskId)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8DCD3] text-xs font-medium text-[#244C3A] hover:border-[#244C3A]"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      Nudge {assignee?.name || 'partner'}
                    </button>
                  )}
                </>
              )}

              {task.status === 'completed' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction({ status: 'pending' as TaskStatus })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8DCD3] text-xs font-medium"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reopen task
                </button>
              )}
            </div>

            {/* 1-Tap Smart Snooze Chips */}
            {task.status !== 'completed' && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-[#616961]">Quick snooze</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: '1h', label: '+1 hour' },
                    { id: 'tonight', label: 'Tonight 7 PM' },
                    { id: 'tomorrow', label: 'Tomorrow 9 AM' },
                    { id: 'weekend', label: 'This weekend' },
                  ].map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleQuickSnooze(chip.id as '1h' | 'tonight' | 'tomorrow' | 'weekend')
                      }
                      className="px-2.5 py-1 rounded-lg bg-[#F8F8F4] hover:bg-[#ECEEE8] border border-[#E4E6DF] text-[11px] font-medium text-[#242824] transition-colors"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {rescheduling && (
              <form
                onSubmit={handleReschedule}
                className="rounded-2xl bg-[#F8F8F4] border border-[#E4E6DF] p-3.5 space-y-3"
              >
                <p className="text-xs font-medium text-[#242824]">Pick a new date & time</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-[#D8DCD3] bg-white text-xs"
                  />
                  <input
                    type="time"
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-[#D8DCD3] bg-white text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRescheduling(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-[#616961]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3.5 py-1.5 rounded-lg bg-[#244C3A] text-white text-xs font-medium"
                  >
                    Confirm reschedule
                  </button>
                </div>
              </form>
            )}

            {/* Shared Checklist / Subtasks */}
            <div className="rounded-2xl border border-[#ECEEE8] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#242824]">
                  <CheckSquare className="w-3.5 h-3.5 text-[#244C3A]" />
                  Checklist
                </span>
                {subtasks.length > 0 && (
                  <span className="text-[11px] text-[#616961]">
                    {subtasks.filter((s) => s.done).length}/{subtasks.length} done
                  </span>
                )}
              </div>

              {subtasks.length > 0 && (
                <div className="space-y-1.5">
                  {subtasks.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 py-1 px-2 rounded-lg hover:bg-[#FAFBF8]"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleSubtask(item.id)}
                        className="flex items-center gap-2 text-left min-w-0 flex-1"
                      >
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            item.done
                              ? 'bg-[#244C3A] border-[#244C3A] text-white'
                              : 'border-[#B8C2B8] bg-white'
                          }`}
                        >
                          {item.done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                        <span
                          className={`text-xs truncate ${
                            item.done ? 'line-through text-[#7D857D]' : 'text-[#242824]'
                          }`}
                        >
                          {item.text}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${item.text}`}
                        onClick={() => handleRemoveSubtask(item.id)}
                        className="text-[#9BA29B] hover:text-rose-700 p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAddSubtask} className="flex gap-1.5 pt-1">
                <input
                  type="text"
                  value={newItemText}
                  onChange={(e) => setNewItemText(e.target.value)}
                  placeholder="Add checklist item..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E4E6DF] text-xs focus:outline-none focus:border-[#244C3A]"
                />
                <button
                  type="submit"
                  disabled={!newItemText.trim() || busy}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F4F5F0] hover:bg-[#E8ECE4] text-xs font-medium text-[#242824] disabled:opacity-50 inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  Add
                </button>
              </form>
            </div>

            {/* Metadata grid */}
            <div className="rounded-2xl border border-[#ECEEE8] divide-y divide-[#ECEEE8] text-xs">
              <div className="p-3.5 flex items-center justify-between">
                <span className="text-[#616961]">Assigned to</span>
                <select
                  value={task.assignedTo}
                  disabled={busy}
                  onChange={(e) => runAction({ assignedTo: e.target.value })}
                  className="font-medium text-[#242824] bg-transparent border border-[#E4E6DF] rounded-lg px-2 py-1 text-xs"
                >
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name} {m.userId === currentUserId ? '(You)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="p-3.5 flex items-center justify-between">
                <span className="text-[#616961]">Created by</span>
                <span className="font-medium text-[#242824]">
                  {creator?.name || 'Member'} · {formatRelativeTime(task.createdAt)}
                </span>
              </div>
              <div className="p-3.5 flex items-center justify-between">
                <span className="text-[#616961] inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  Schedule
                </span>
                <span className="font-medium text-[#242824]">
                  {formatDueDate(task.dueDate, timezone)}
                  {formatDueTime(task.dueTime, task.timeLabel)
                    ? ` · ${formatDueTime(task.dueTime, task.timeLabel)}`
                    : ''}
                </span>
              </div>
              <div className="p-3.5 flex items-center justify-between">
                <span className="text-[#616961]">Category & Priority</span>
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-[#F4F5F0] font-medium">
                    {CATEGORY_LABELS[task.category]}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md font-medium ${PRIORITY_META[task.priority].className}`}>
                    {PRIORITY_META[task.priority].label}
                  </span>
                </div>
              </div>
              {recurrenceLabel && (
                <div className="p-3.5 flex items-center justify-between">
                  <span className="text-[#616961] inline-flex items-center gap-1.5">
                    <Repeat className="w-3.5 h-3.5" />
                    Recurrence
                  </span>
                  <span className="font-medium text-[#244C3A]">{recurrenceLabel}</span>
                </div>
              )}
              {task.completedAt && (
                <div className="p-3.5 flex items-center justify-between">
                  <span className="text-[#616961] inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Completed
                  </span>
                  <span className="font-medium text-emerald-800">
                    {completer?.name || assignee?.name || 'Member'} ·{' '}
                    {formatRelativeTime(task.completedAt)}
                  </span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
