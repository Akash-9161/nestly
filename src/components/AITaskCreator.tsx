import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Repeat,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { CreateTaskPayload } from '../services/dataClient';
import { useVoiceInput } from '../services/voiceInput';
import type {
  AIExtractedTask,
  RecurrenceFrequency,
  SubtaskItem,
  TaskCategory,
  TaskPriority,
  UserProfile,
} from '../types/nestly';
import { CATEGORY_LABELS } from '../utils/formatters';

interface AITaskCreatorProps {
  currentUser: UserProfile;
  members: UserProfile[];
  geminiConfigured: boolean;
  initialText?: string | null;
  onExtract: (message: string, timezone: string) => Promise<AIExtractedTask>;
  onSaveTasks: (payloads: CreateTaskPayload[]) => Promise<void>;
  onClose: () => void;
}

interface DraftTask {
  title: string;
  description: string;
  assignedTo: string;
  dueDate: string;
  dueTime: string;
  priority: TaskPriority;
  category: TaskCategory;
  recurrenceFreq: RecurrenceFrequency;
  customLabel: string;
  subtasks: SubtaskItem[];
  clarification: string | null;
  clarificationFields?: Array<'due_date' | 'due_time' | 'assignee' | 'title'>;
  engine?: 'gemini' | 'local-parser';
}

const SAMPLE_PROMPTS = [
  'Pay electricity bill tomorrow at 10 AM.',
  'Buy medicines for Mom tonight.',
  'Buy groceries: milk, eggs, sourdough bread, coffee beans.',
  'Pay Wi-Fi bill tomorrow at 9 AM and remind Maya to book dentist Friday.',
];

export const AITaskCreator: React.FC<AITaskCreatorProps> = ({
  currentUser,
  members,
  geminiConfigured,
  initialText,
  onExtract,
  onSaveTasks,
  onClose,
}) => {
  const [message, setMessage] = useState(initialText || '');
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftTask[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [manualMode, setManualMode] = useState(false);
  const [newSubtaskText, setNewSubtaskText] = useState('');

  const { supported: voiceSupported, listening, error: voiceError, toggleListening } = useVoiceInput(
    (transcript) => setMessage(transcript),
  );

  const toDraft = (res: AIExtractedTask): DraftTask => ({
    title: res.task_title,
    description: res.description,
    assignedTo: res.assignee_user_id || currentUser.userId,
    dueDate: res.due_date || '',
    dueTime: res.due_time || '',
    priority: res.priority || 'medium',
    category: res.category || 'general',
    recurrenceFreq: res.recurrence?.frequency || 'none',
    customLabel: res.recurrence?.customLabel || '',
    subtasks: res.subtasks ? [...res.subtasks] : [],
    clarification: res.clarification_needed || null,
    clarificationFields: res.clarification_fields,
    engine: res.engine,
  });

  const handleExtract = async (inputMsg?: string) => {
    const query = (inputMsg ?? message).trim();
    if (!query) {
      setError('Type, paste, or speak a reminder first.');
      return;
    }
    setMessage(query);
    setError(null);
    setExtracting(true);
    try {
      const res = await onExtract(query, currentUser.timezone);
      const list = res.tasks && res.tasks.length > 0 ? res.tasks : [res];
      setDrafts(list.map(toDraft));
      setActiveIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse task.');
    } finally {
      setExtracting(false);
    }
  };

  useEffect(() => {
    if (initialText && initialText.trim()) {
      handleExtract(initialText);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enableManualMode = () => {
    setManualMode((prev) => {
      const next = !prev;
      if (next && drafts.length === 0) {
        setDrafts([
          {
            title: '',
            description: '',
            assignedTo: currentUser.userId,
            dueDate: '',
            dueTime: '',
            priority: 'medium',
            category: 'general',
            recurrenceFreq: 'none',
            customLabel: '',
            subtasks: [],
            clarification: null,
          },
        ]);
        setActiveIndex(0);
      }
      setError(null);
      return next;
    });
  };

  const activeDraft = drafts[activeIndex] || null;

  const updateActiveDraft = (patch: Partial<DraftTask>) => {
    setDrafts((prev) => prev.map((d, i) => (i === activeIndex ? { ...d, ...patch } : d)));
  };

  const handleAddSubtask = () => {
    const text = newSubtaskText.trim();
    if (!text || !activeDraft) return;
    updateActiveDraft({
      subtasks: [
        ...activeDraft.subtasks,
        { id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text, done: false },
      ],
    });
    setNewSubtaskText('');
  };

  const toPayload = (d: DraftTask): CreateTaskPayload => ({
    title: d.title.trim(),
    description: d.description.trim(),
    assignedTo: d.assignedTo,
    dueDate: d.dueDate || null,
    dueTime: d.dueTime || null,
    priority: d.priority,
    category: d.category,
    recurrence:
      d.recurrenceFreq === 'none'
        ? { frequency: 'none' }
        : {
            frequency: d.recurrenceFreq,
            interval: 1,
            ...(d.recurrenceFreq === 'custom' && d.customLabel.trim()
              ? { customLabel: d.customLabel.trim() }
              : {}),
          },
    subtasks: d.subtasks,
    sourceMessage: message.trim() || undefined,
  });

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (drafts.length === 0) return;
    for (const d of drafts) {
      if (!d.title.trim()) {
        setError('Every task needs a title.');
        return;
      }
    }
    setError(null);
    setSaving(true);
    try {
      await onSaveTasks(drafts.map(toPayload));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save task.');
    } finally {
      setSaving(false);
    }
  };

  const removeDraftAt = (idx: number) => {
    setDrafts((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setActiveIndex((curr) => Math.max(0, Math.min(curr, next.length - 1)));
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#242824]/40 backdrop-blur-[2px] p-0 sm:p-4">
      <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl border border-[#E4E6DF] shadow-xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#ECEEE8] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#244C3A] text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-[#F2D58A]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#242824]">New Shared Task</h2>
              <p className="text-[11px] text-[#616961]">
                {geminiConfigured
                  ? 'Gemini AI · Supports single or multi-task chat snippets'
                  : 'Smart parser · Supports multi-task pastes & checklists'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={enableManualMode}
              className="text-xs font-medium text-[#244C3A] hover:underline px-2 py-1"
            >
              {manualMode ? 'Use AI input' : 'Manual form'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded-lg text-[#616961] hover:bg-[#F4F5F0]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {!manualMode && (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-[#242824]">
                Paste a family chat or speak a reminder
              </label>
              <div className="relative">
                <textarea
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleExtract();
                    }
                  }}
                  placeholder='e.g. "Pay electricity bill tomorrow at 10 AM" or paste multiple items...'
                  className="w-full pr-24 pl-3.5 py-3 rounded-2xl border border-[#D8DCD3] bg-[#FCFDFB] text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#244C3A]/20 focus:border-[#244C3A]"
                />
                <div className="absolute right-2 bottom-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleListening}
                    title={voiceSupported ? 'Speak task' : 'Voice input unsupported'}
                    className={`p-2 rounded-xl border transition-colors ${
                      listening
                        ? 'bg-rose-50 border-rose-300 text-rose-700 animate-pulse'
                        : 'bg-white border-[#D8DCD3] text-[#454D45] hover:border-[#244C3A]'
                    }`}
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    disabled={extracting || !message.trim()}
                    onClick={() => handleExtract()}
                    className="px-3 py-2 rounded-xl bg-[#244C3A] text-white text-xs font-medium hover:bg-[#1D3E2F] disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {extracting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Extract
                  </button>
                </div>
              </div>

              {voiceError && <p className="text-[11px] text-amber-800">{voiceError}</p>}

              {drafts.length === 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-[#616961]">Try an example:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {SAMPLE_PROMPTS.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => handleExtract(sample)}
                        className="text-[11px] px-2.5 py-1.5 rounded-xl bg-[#F4F5F0] hover:bg-[#E8ECE4] text-[#242824] text-left transition-colors"
                      >
                        “{sample}”
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          {/* Multi-task switcher tabs */}
          {drafts.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {drafts.map((d, idx) => (
                <div
                  key={idx}
                  className={`inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-xl text-xs font-medium border shrink-0 transition-colors ${
                    idx === activeIndex
                      ? 'bg-[#244C3A] text-white border-[#244C3A]'
                      : 'bg-[#F8F8F4] text-[#242824] border-[#E4E6DF]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className="truncate max-w-[140px]"
                  >
                    {idx + 1}. {d.title || 'Task'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove task ${idx + 1}`}
                    onClick={() => removeDraftAt(idx)}
                    className="p-0.5 rounded hover:bg-black/10"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {activeDraft?.clarification && (
            <div className="rounded-2xl bg-[#F2D58A]/45 border border-[#E4C268] p-3.5 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#6B4E08] mt-0.5 shrink-0" />
              <div className="text-xs text-[#3E300B]">
                <p className="font-semibold">Quick clarification needed</p>
                <p className="mt-0.5">{activeDraft.clarification}</p>
              </div>
            </div>
          )}

          {activeDraft && (
            <form
              id="nestly-task-confirm-form"
              onSubmit={handleConfirmSave}
              className="rounded-2xl border border-[#D8DCD3] bg-[#FAFBF8] p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#244C3A]">
                  {manualMode
                    ? 'Task details'
                    : drafts.length > 1
                      ? `Review task ${activeIndex + 1} of ${drafts.length}`
                      : 'Review & confirm extracted task'}
                </span>
                {activeDraft.engine && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white border border-[#E4E6DF] text-[#616961]">
                    {activeDraft.engine === 'gemini' ? 'Gemini JSON' : 'Local Parser'}
                  </span>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#454D45] mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={activeDraft.title}
                  onChange={(e) => updateActiveDraft({ title: e.target.value })}
                  placeholder="Pay electricity bill"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] bg-white text-sm focus:outline-none focus:border-[#244C3A]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={activeDraft.description}
                  onChange={(e) => updateActiveDraft({ description: e.target.value })}
                  placeholder="Optional context or details..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] bg-white text-xs resize-none focus:outline-none focus:border-[#244C3A]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                    Assign to
                  </label>
                  <select
                    value={activeDraft.assignedTo}
                    onChange={(e) => updateActiveDraft({ assignedTo: e.target.value })}
                    className={`w-full px-3 py-2 rounded-xl border bg-white text-xs focus:outline-none focus:border-[#244C3A] ${
                      activeDraft.clarificationFields?.includes('assignee')
                        ? 'border-amber-500 ring-2 ring-amber-200'
                        : 'border-[#D8DCD3]'
                    }`}
                  >
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name} {m.userId === currentUser.userId ? '(You)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                    Category
                  </label>
                  <select
                    value={activeDraft.category}
                    onChange={(e) =>
                      updateActiveDraft({ category: e.target.value as TaskCategory })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] bg-white text-xs focus:outline-none focus:border-[#244C3A]"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                    Due date
                  </label>
                  <input
                    type="date"
                    value={activeDraft.dueDate}
                    onChange={(e) => updateActiveDraft({ dueDate: e.target.value })}
                    className={`w-full px-3 py-2 rounded-xl border bg-white text-xs focus:outline-none focus:border-[#244C3A] ${
                      activeDraft.clarificationFields?.includes('due_date') && !activeDraft.dueDate
                        ? 'border-amber-500 ring-2 ring-amber-200'
                        : 'border-[#D8DCD3]'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                    Due time
                  </label>
                  <input
                    type="time"
                    value={activeDraft.dueTime}
                    onChange={(e) => updateActiveDraft({ dueTime: e.target.value })}
                    className={`w-full px-3 py-2 rounded-xl border bg-white text-xs focus:outline-none focus:border-[#244C3A] ${
                      activeDraft.clarificationFields?.includes('due_time') && !activeDraft.dueTime
                        ? 'border-amber-500 ring-2 ring-amber-200'
                        : 'border-[#D8DCD3]'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                    Priority
                  </label>
                  <select
                    value={activeDraft.priority}
                    onChange={(e) =>
                      updateActiveDraft({ priority: e.target.value as TaskPriority })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] bg-white text-xs focus:outline-none focus:border-[#244C3A]"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Repeat className="w-3 h-3" />
                      Repeat
                    </span>
                  </label>
                  <select
                    value={activeDraft.recurrenceFreq}
                    onChange={(e) =>
                      updateActiveDraft({
                        recurrenceFreq: e.target.value as RecurrenceFrequency,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] bg-white text-xs focus:outline-none focus:border-[#244C3A]"
                  >
                    <option value="none">One-time</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
              </div>

              {activeDraft.recurrenceFreq === 'custom' && (
                <div>
                  <label className="block text-[11px] font-medium text-[#454D45] mb-1">
                    Custom schedule note
                  </label>
                  <input
                    type="text"
                    value={activeDraft.customLabel}
                    onChange={(e) => updateActiveDraft({ customLabel: e.target.value })}
                    placeholder="e.g. Every 2nd Saturday"
                    className="w-full px-3 py-2 rounded-xl border border-[#D8DCD3] bg-white text-xs focus:outline-none focus:border-[#244C3A]"
                  />
                </div>
              )}

              {/* Checklist Items */}
              <div className="pt-2 border-t border-[#ECEEE8] space-y-2">
                <label className="block text-[11px] font-medium text-[#454D45]">
                  <span className="inline-flex items-center gap-1">
                    <CheckSquare className="w-3 h-3" />
                    Checklist items (optional)
                  </span>
                </label>
                {activeDraft.subtasks.length > 0 && (
                  <div className="space-y-1">
                    {activeDraft.subtasks.map((sub) => (
                      <div
                        key={sub.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-[#E4E6DF] text-xs"
                      >
                        <span className="truncate">{sub.text}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveDraft({
                              subtasks: activeDraft.subtasks.filter((s) => s.id !== sub.id),
                            })
                          }
                          className="text-[#7D857D] hover:text-rose-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newSubtaskText}
                    onChange={(e) => setNewSubtaskText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSubtask();
                      }
                    }}
                    placeholder="Add item (e.g. Oat milk)"
                    className="flex-1 px-3 py-1.5 rounded-xl border border-[#D8DCD3] bg-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddSubtask}
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-[#D8DCD3] text-xs font-medium hover:border-[#244C3A] inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        {activeDraft && (
          <div className="px-5 py-3.5 border-t border-[#ECEEE8] bg-white flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#D8DCD3] text-xs font-medium text-[#454D45] hover:bg-[#F4F5F0]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="nestly-task-confirm-form"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#244C3A] text-white text-xs font-medium hover:bg-[#1D3E2F] inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              {drafts.length > 1 ? `Save all (${drafts.length}) & Notify` : 'Save & Notify'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
