import React from 'react';
import { BellRing, Calendar, Check, CheckSquare, Clock, Repeat } from 'lucide-react';
import type { Task, UserProfile } from '../types/nestly';
import {
  CATEGORY_LABELS,
  PRIORITY_META,
  STATUS_META,
  formatDueDate,
  formatDueTime,
  formatRecurrence,
  getInitials,
} from '../utils/formatters';

interface TaskCardProps {
  task: Task;
  members: UserProfile[];
  currentUserId: string;
  timezone?: string;
  selected?: boolean;
  onSelect: (task: Task) => void;
  onToggleComplete: (task: Task) => void;
  onAccept?: (task: Task) => void;
  onNudge?: (task: Task) => void;
}

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  members,
  currentUserId,
  timezone,
  selected,
  onSelect,
  onToggleComplete,
  onAccept,
  onNudge,
}) => {
  const assignee = members.find((m) => m.userId === task.assignedTo);
  const creator = members.find((m) => m.userId === task.createdBy);
  const isCompleted = task.status === 'completed';
  const statusMeta = STATUS_META[task.status];
  const priorityMeta = PRIORITY_META[task.priority];
  const recurrenceLabel = formatRecurrence(task.recurrence);
  const dueDateLabel = formatDueDate(task.dueDate, timezone);
  const dueTimeLabel = formatDueTime(task.dueTime, task.timeLabel);
  const subtasks = task.subtasks || [];
  const doneSubtasks = subtasks.filter((s) => s.done).length;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(task)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(task);
        }
      }}
      className={`group rounded-2xl border bg-white p-3.5 sm:p-4 transition-all cursor-pointer ${
        selected
          ? 'border-[#244C3A] ring-2 ring-[#244C3A]/15 shadow-soft'
          : 'border-[#E4E6DF] hover:border-[#A8BFA8] shadow-card'
      } ${isCompleted ? 'opacity-75' : ''}`}
    >
      <div className="flex items-start gap-3">
        {/* Completion toggle button */}
        <button
          type="button"
          aria-label={isCompleted ? `Mark "${task.title}" pending` : `Complete "${task.title}"`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleComplete(task);
          }}
          className={`mt-0.5 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
            isCompleted
              ? 'bg-[#244C3A] border-[#244C3A] text-white'
              : task.status === 'overdue'
                ? 'border-rose-400 hover:border-[#244C3A] bg-rose-50/40'
                : 'border-[#B8C2B8] hover:border-[#244C3A] bg-white'
          }`}
        >
          {isCompleted && <Check className="w-3 h-3 stroke-[2.5]" />}
        </button>

        {/* Main body */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3
              className={`text-sm font-medium leading-snug ${
                isCompleted ? 'line-through text-[#616961]' : 'text-[#242824]'
              }`}
            >
              {task.title}
            </h3>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border shrink-0 ${statusMeta.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
              {statusMeta.label}
            </span>
          </div>

          {task.description && (
            <p className="mt-1 text-xs text-[#616961] line-clamp-1">{task.description}</p>
          )}

          {/* Metadata row */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#616961]">
            {task.dueDate && (
              <span
                className={`inline-flex items-center gap-1 ${
                  task.status === 'overdue' ? 'text-rose-700 font-medium' : ''
                }`}
              >
                <Calendar className="w-3.5 h-3.5 text-[#616961]" />
                {dueDateLabel}
              </span>
            )}
            {dueTimeLabel && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#616961]" />
                {dueTimeLabel}
              </span>
            )}
            <span className="px-2 py-0.5 rounded-md bg-[#F4F5F0] text-[#454D45] font-medium text-[11px]">
              {CATEGORY_LABELS[task.category]}
            </span>
            <span className={`px-2 py-0.5 rounded-md font-medium text-[11px] ${priorityMeta.className}`}>
              {priorityMeta.label}
            </span>
            {recurrenceLabel && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#244C3A] font-medium">
                <Repeat className="w-3 h-3" />
                {recurrenceLabel}
              </span>
            )}
            {subtasks.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#454D45] font-medium">
                <CheckSquare className="w-3 h-3 text-[#244C3A]" />
                {doneSubtasks}/{subtasks.length} items
              </span>
            )}
          </div>

          {/* Footer: Assignee & quick action */}
          <div className="mt-3 pt-2.5 border-t border-[#F1F2EC] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-5 h-5 rounded-full text-[10px] font-semibold text-white flex items-center justify-center shrink-0"
                style={{ backgroundColor: assignee?.avatarColor || '#244C3A' }}
              >
                {getInitials(assignee?.name || '?')}
              </span>
              <span className="text-xs text-[#454D45] truncate">
                {assignee?.userId === currentUserId
                  ? 'Assigned to you'
                  : `For ${assignee?.name || 'Member'}`}
                {creator && creator.userId !== task.assignedTo && (
                  <span className="text-[#7D857D]"> · from {creator.name}</span>
                )}
              </span>
            </div>

            {task.status === 'pending' &&
            task.assignedTo === currentUserId &&
            task.createdBy !== currentUserId &&
            onAccept ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAccept(task);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#244C3A] text-white text-[11px] font-medium hover:bg-[#1D3E2F] transition-colors shrink-0"
              >
                Accept
              </button>
            ) : !isCompleted &&
              task.assignedTo !== currentUserId &&
              (task.status === 'pending' || task.status === 'overdue') &&
              onNudge ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNudge(task);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F5F0] hover:bg-[#E7EAE2] text-[#244C3A] text-[11px] font-medium transition-colors shrink-0"
              >
                <BellRing className="w-3 h-3" />
                Nudge
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
