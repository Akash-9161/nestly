import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { ActivityItem, Task, UserProfile } from '../types/nestly';
import { formatRelativeTime, getTimeGreeting, getTodayYmd } from '../utils/formatters';
import { TaskCard } from './TaskCard';

export type DashboardFilter =
  | 'all'
  | 'mine'
  | 'assigned_by_me'
  | 'pending'
  | 'completed'
  | 'overdue';

interface DashboardViewProps {
  currentUser: UserProfile;
  householdName: string;
  members: UserProfile[];
  tasks: Task[];
  activity: ActivityItem[];
  selectedTaskId: string | null;
  tasksOnlyMode?: boolean;
  onSelectTask: (task: Task) => void;
  onToggleComplete: (task: Task) => void;
  onAcceptTask: (task: Task) => void;
  onNudgeTask: (task: Task) => void;
  onOpenCreate: (prefillText?: string) => void;
  onOpenActivity: () => void;
}

const FILTER_OPTIONS: Array<{ id: DashboardFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'mine', label: 'My tasks' },
  { id: 'assigned_by_me', label: 'Assigned by me' },
  { id: 'pending', label: 'Pending' },
  { id: 'completed', label: 'Completed' },
  { id: 'overdue', label: 'Overdue' },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  currentUser,
  householdName,
  members,
  tasks,
  activity,
  selectedTaskId,
  tasksOnlyMode = false,
  onSelectTask,
  onToggleComplete,
  onAcceptTask,
  onNudgeTask,
  onOpenCreate,
  onOpenActivity,
}) => {
  const [filter, setFilter] = useState<DashboardFilter>('all');
  const [search, setSearch] = useState('');
  const [quickInput, setQuickInput] = useState('');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const todayYmd = getTodayYmd(currentUser.timezone);
  const greeting = getTimeGreeting();

  // Next 7 days strip
  const weekDays = useMemo(() => {
    const base = new Date(`${todayYmd}T00:00:00Z`);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setUTCDate(base.getUTCDate() + i);
      const ymd = d.toISOString().slice(0, 10);
      const weekday =
        i === 0
          ? 'Today'
          : new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(d);
      const dayNum = d.getUTCDate();
      const count = tasks.filter((t) => t.status !== 'completed' && t.dueDate === ymd).length;
      return { ymd, weekday, dayNum, count };
    });
  }, [tasks, todayYmd]);

  const stats = useMemo(() => {
    const active = tasks.filter((t) => t.status !== 'completed');
    const overdue = active.filter((t) => t.status === 'overdue');
    const today = active.filter((t) => t.dueDate === todayYmd && t.status !== 'overdue');
    const assignedToMe = active.filter((t) => t.assignedTo === currentUser.userId);
    const assignedByMe = active.filter(
      (t) => t.createdBy === currentUser.userId && t.assignedTo !== currentUser.userId,
    );
    const completed = tasks.filter((t) => t.status === 'completed');
    return { overdue, today, assignedToMe, assignedByMe, completed };
  }, [currentUser.userId, tasks, todayYmd]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (selectedDay && t.dueDate !== selectedDay) return false;
      if (q) {
        const hay = `${t.title} ${t.description} ${t.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === 'mine') return t.assignedTo === currentUser.userId && t.status !== 'completed';
      if (filter === 'assigned_by_me') return t.createdBy === currentUser.userId;
      if (filter === 'pending')
        return (
          t.status === 'pending' ||
          t.status === 'accepted' ||
          t.status === 'in_progress' ||
          t.status === 'rescheduled'
        );
      if (filter === 'completed') return t.status === 'completed';
      if (filter === 'overdue') return t.status === 'overdue';
      return true;
    });
  }, [currentUser.userId, filter, search, selectedDay, tasks]);

  const sections = useMemo(() => {
    const overdue = filteredTasks.filter((t) => t.status === 'overdue');
    const todayPending = filteredTasks.filter(
      (t) => t.status !== 'completed' && t.status !== 'overdue' && t.dueDate === todayYmd,
    );
    const upcoming = filteredTasks.filter(
      (t) => t.status !== 'completed' && t.status !== 'overdue' && t.dueDate !== todayYmd,
    );
    const completed = filteredTasks.filter((t) => t.status === 'completed');
    return { overdue, todayPending, upcoming, completed };
  }, [filteredTasks, todayYmd]);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickInput.trim();
    setQuickInput('');
    onOpenCreate(text || undefined);
  };

  const renderSection = (
    title: string,
    items: Task[],
    emptyText?: string,
  ) => {
    if (items.length === 0 && !emptyText) return null;
    return (
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#616961]">
              {title}
            </h2>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#ECEEE8] text-[#454D45]">
              {items.length}
            </span>
          </div>
        </div>
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D8DCD3] p-5 text-center text-xs text-[#616961]">
            {emptyText}
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((task) => (
              <TaskCard
                key={task.taskId}
                task={task}
                members={members}
                currentUserId={currentUser.userId}
                timezone={currentUser.timezone}
                selected={task.taskId === selectedTaskId}
                onSelect={onSelectTask}
                onToggleComplete={onToggleComplete}
                onAccept={onAcceptTask}
                onNudge={onNudgeTask}
              />
            ))}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-6">
      {/* Greeting & Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#244C3A]">{householdName}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#242824] mt-0.5">
            {tasksOnlyMode ? 'Shared Tasks' : `${greeting}, ${currentUser.name}`}
          </h1>
          <p className="text-xs text-[#616961] mt-1">
            {stats.today.length} due today · {stats.assignedToMe.length} assigned to you ·{' '}
            {stats.assignedByMe.length} assigned by you
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenCreate()}
          className="hidden sm:inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#244C3A] text-white text-sm font-medium hover:bg-[#1D3E2F] transition-colors shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          + Create Task
          <kbd className="hidden md:inline-block ml-1 px-1.5 py-0.5 text-[10px] rounded bg-white/15 font-sans">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Direct Inline Quick-Add Input */}
      {!tasksOnlyMode && (
        <form
          onSubmit={handleQuickSubmit}
          className="rounded-2xl bg-white border border-[#D8DCD3] focus-within:border-[#244C3A] focus-within:ring-2 focus-within:ring-[#244C3A]/15 px-3 py-2 shadow-card flex items-center gap-2.5 transition-all"
        >
          <span className="w-8 h-8 rounded-xl bg-[#244C3A]/10 text-[#244C3A] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </span>
          <input
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder='Type or paste a chat… e.g. "Pay electricity bill tomorrow at 10 AM"'
            className="flex-1 min-w-0 bg-transparent text-sm text-[#242824] placeholder:text-[#7D857D] focus:outline-none py-1.5"
          />
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-[#244C3A] text-white text-xs font-medium shrink-0 hover:bg-[#1D3E2F] transition-colors"
          >
            {quickInput.trim() ? 'Extract' : '+ Create Task'}
          </button>
        </form>
      )}

      {/* Summary Strip */}
      {!tasksOnlyMode && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-2xl bg-white border border-[#E4E6DF] p-3.5">
            <div className="flex items-center justify-between text-xs text-[#616961]">
              <span>Today</span>
              <CalendarClock className="w-3.5 h-3.5 text-[#244C3A]" />
            </div>
            <p className="text-xl font-semibold text-[#242824] mt-1">{stats.today.length}</p>
          </div>
          <div className="rounded-2xl bg-white border border-[#E4E6DF] p-3.5">
            <div className="flex items-center justify-between text-xs text-[#616961]">
              <span>Overdue</span>
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
            </div>
            <p
              className={`text-xl font-semibold mt-1 ${
                stats.overdue.length > 0 ? 'text-rose-700' : 'text-[#242824]'
              }`}
            >
              {stats.overdue.length}
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-[#E4E6DF] p-3.5">
            <div className="flex items-center justify-between text-xs text-[#616961]">
              <span>For me</span>
              <Sparkles className="w-3.5 h-3.5 text-[#244C3A]" />
            </div>
            <p className="text-xl font-semibold text-[#242824] mt-1">{stats.assignedToMe.length}</p>
          </div>
          <div className="rounded-2xl bg-white border border-[#E4E6DF] p-3.5">
            <div className="flex items-center justify-between text-xs text-[#616961]">
              <span>Completed</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
            </div>
            <p className="text-xl font-semibold text-[#242824] mt-1">{stats.completed.length}</p>
          </div>
        </div>
      )}

      {/* Compact 7-Day Workload Strip */}
      <div className="rounded-2xl bg-white border border-[#E4E6DF] p-3 space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#616961]">
            7-day schedule
          </span>
          {selectedDay && (
            <button
              type="button"
              onClick={() => setSelectedDay(null)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#244C3A] hover:underline"
            >
              <X className="w-3 h-3" />
              Clear date filter
            </button>
          )}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {weekDays.map((day) => {
            const active = selectedDay === day.ymd;
            return (
              <button
                key={day.ymd}
                type="button"
                onClick={() => setSelectedDay(active ? null : day.ymd)}
                className={`py-2 px-1 rounded-xl border text-center transition-colors ${
                  active
                    ? 'bg-[#244C3A] text-white border-[#244C3A]'
                    : 'bg-[#FAFBF8] hover:border-[#A8BFA8] border-[#ECEEE8] text-[#242824]'
                }`}
              >
                <span
                  className={`block text-[10px] ${active ? 'text-white/80' : 'text-[#616961]'}`}
                >
                  {day.weekday}
                </span>
                <span className="block text-sm font-semibold mt-0.5">{day.dayNum}</span>
                <span
                  className={`inline-block mt-1 px-1.5 py-0.2 rounded-full text-[10px] font-medium ${
                    day.count > 0
                      ? active
                        ? 'bg-[#F2D58A] text-[#242824]'
                        : 'bg-[#244C3A]/10 text-[#244C3A]'
                      : active
                        ? 'text-white/50'
                        : 'text-[#A0A7A0]'
                  }`}
                >
                  {day.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#7D857D] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search household tasks..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#E4E6DF] bg-white text-sm focus:outline-none focus:border-[#244C3A]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                filter === opt.id
                  ? 'bg-[#244C3A] text-white'
                  : 'bg-white border border-[#E4E6DF] text-[#454D45] hover:border-[#A8BFA8]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Task Sections */}
      <div className="space-y-6">
        {renderSection('Overdue', sections.overdue)}
        {renderSection(
          "Today's pending",
          sections.todayPending,
          filter === 'all' && !selectedDay ? 'Nothing pending for today.' : undefined,
        )}
        {renderSection('Upcoming', sections.upcoming)}
        {renderSection('Completed', sections.completed)}
        {filteredTasks.length === 0 && (
          <div className="rounded-2xl bg-white border border-[#E4E6DF] p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[#242824]">No tasks match this filter</p>
            <p className="text-xs text-[#616961]">
              Try switching filters or create a new shared task.
            </p>
          </div>
        )}
      </div>

      {/* Household Activity Preview */}
      {!tasksOnlyMode && activity.length > 0 && (
        <section className="rounded-2xl bg-white border border-[#E4E6DF] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#616961]">
              Recent household activity
            </h2>
            <button
              type="button"
              onClick={onOpenActivity}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#244C3A] hover:underline"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {activity.slice(0, 4).map((item) => (
              <div
                key={item.activityId}
                onClick={() => item.taskId && onOpenActivity()}
                className="flex items-center justify-between gap-3 text-xs py-1 border-b last:border-b-0 border-[#F3F4EF]"
              >
                <span className="text-[#242824] truncate">{item.action}</span>
                <span className="text-[#7D857D] shrink-0 text-[11px]">
                  {formatRelativeTime(item.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
