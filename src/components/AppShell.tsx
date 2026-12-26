import React from 'react';
import {
  Activity,
  Bell,
  CheckSquare,
  Download,
  Home,
  Plus,
  Settings,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type { Task, UserProfile } from '../types/nestly';
import { getInitials } from '../utils/formatters';
import { NestlyLogo } from './NestlyLogo';
import { TaskDetailPanel } from './TaskDetailPanel';
import type { UpdateTaskPayload } from '../services/dataClient';

export type AppRoute =
  | 'home'
  | 'tasks'
  | 'activity'
  | 'notifications'
  | 'members'
  | 'settings';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  user: UserProfile;
  householdName: string;
  unreadNotifications: number;
  selectedTask: Task | null;
  members: UserProfile[];
  pwa: {
    canInstall: boolean;
    isIosSafari: boolean;
    isOnline: boolean;
    dismissedBanner: boolean;
    promptInstall: () => Promise<boolean>;
    dismissBanner: () => void;
  };
  onCloseTask: () => void;
  onUpdateTask: (taskId: string, patch: UpdateTaskPayload) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onNudgeTask: (taskId: string) => Promise<void>;
  onOpenCreate: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  route,
  onNavigate,
  user,
  householdName,
  unreadNotifications,
  selectedTask,
  members,
  pwa,
  onCloseTask,
  onUpdateTask,
  onDeleteTask,
  onNudgeTask,
  onOpenCreate,
  children,
}) => {
  const navItems: Array<{ id: AppRoute; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'tasks', label: 'Tasks', icon: <CheckSquare className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4" />,
      badge: unreadNotifications,
    },
    { id: 'activity', label: 'Activity', icon: <Activity className="w-4 h-4" /> },
    { id: 'members', label: 'Household', icon: <Users className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const mobileTabs: Array<{ id: AppRoute; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
    { id: 'tasks', label: 'Tasks', icon: <CheckSquare className="w-5 h-5" /> },
    { id: 'activity', label: 'Activity', icon: <Activity className="w-5 h-5" /> },
    { id: 'settings', label: 'Profile', icon: <Settings className="w-5 h-5" /> },
  ];

  const showInstallBanner = !pwa.dismissedBanner && (pwa.canInstall || pwa.isIosSafari);

  return (
    <div className="min-h-screen bg-[#F8F8F4] text-[#242824] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-[#E4E6DF] p-4 justify-between">
        <div className="space-y-6">
          <div className="px-2 pt-1">
            <NestlyLogo size="md" showTagline />
          </div>

          <button
            type="button"
            onClick={onOpenCreate}
            className="w-full py-2.5 px-3.5 rounded-xl bg-[#244C3A] text-white text-sm font-medium hover:bg-[#1D3E2F] transition-colors flex items-center justify-center gap-2 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            + Create Task
          </button>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#244C3A]/10 text-[#244C3A]'
                      : 'text-[#4D554D] hover:bg-[#F4F5F0]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.badge ? (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#244C3A] text-white text-[10px] font-semibold">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {pwa.canInstall && (
            <button
              type="button"
              onClick={() => pwa.promptInstall()}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#A8BFA8] bg-[#F8FAF8] text-xs font-medium text-[#244C3A] hover:bg-[#EEF3EE] transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Install Nestly App
            </button>
          )}
        </div>

        {/* User Footer */}
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#F4F5F0] text-left transition-colors"
        >
          <span
            className="w-8 h-8 rounded-full text-xs font-semibold text-white flex items-center justify-center shrink-0"
            style={{ backgroundColor: user.avatarColor || '#244C3A' }}
          >
            {getInitials(user.name)}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#242824] truncate">{user.name}</p>
            <p className="text-[11px] text-[#616961] truncate">{householdName}</p>
          </div>
        </button>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#F8F8F4]/95 backdrop-blur border-b border-[#E4E6DF] px-4 py-3 flex items-center justify-between">
        <NestlyLogo size="sm" />
        <div className="flex items-center gap-2">
          {!pwa.isOnline && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-medium">
              <WifiOff className="w-3 h-3" />
              Offline
            </span>
          )}
          <button
            type="button"
            onClick={() => onNavigate('members')}
            aria-label="Household members"
            className="p-2 rounded-xl bg-white border border-[#E4E6DF] text-[#242824]"
          >
            <Users className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            aria-label="Notifications"
            className="relative p-2 rounded-xl bg-white border border-[#E4E6DF] text-[#242824]"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#244C3A] text-white text-[10px] font-semibold flex items-center justify-center">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Content + Contextual Task Panel */}
      <div className="flex-1 lg:pl-64 flex min-h-screen">
        <main className="flex-1 min-w-0 px-4 sm:px-8 py-6 pb-28 lg:pb-10 max-w-4xl space-y-4">
          {!pwa.isOnline && (
            <div className="hidden lg:flex items-center gap-2 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>You are offline. Changes will sync once your connection returns.</span>
            </div>
          )}

          {showInstallBanner && (
            <div className="rounded-2xl bg-white border border-[#A8BFA8] px-4 py-3 flex items-center justify-between gap-3 shadow-card">
              <div className="flex items-center gap-2.5 min-w-0">
                <Download className="w-4 h-4 text-[#244C3A] shrink-0" />
                <p className="text-xs text-[#242824]">
                  {pwa.canInstall ? (
                    <span>
                      <strong>Install Nestly</strong> as an app for one-tap access & share-sheet
                      capture.
                    </span>
                  ) : (
                    <span>
                      Install on iPhone/iPad: tap <strong>Share</strong> then{' '}
                      <strong>Add to Home Screen</strong>.
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {pwa.canInstall && (
                  <button
                    type="button"
                    onClick={() => pwa.promptInstall()}
                    className="px-3 py-1.5 rounded-lg bg-[#244C3A] text-white text-xs font-medium"
                  >
                    Install
                  </button>
                )}
                <button
                  type="button"
                  onClick={pwa.dismissBanner}
                  aria-label="Dismiss install banner"
                  className="p-1 rounded-lg text-[#616961] hover:bg-[#F4F5F0]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {children}
        </main>

        {/* Desktop Contextual Task Panel */}
        {selectedTask && (
          <aside className="hidden xl:block w-96 shrink-0 sticky top-0 h-screen">
            <TaskDetailPanel
              task={selectedTask}
              members={members}
              currentUserId={user.userId}
              timezone={user.timezone}
              onUpdate={onUpdateTask}
              onDelete={onDeleteTask}
              onNudge={onNudgeTask}
              onClose={onCloseTask}
            />
          </aside>
        )}
      </div>

      {/* Tablet / Mobile Task Detail Sheet */}
      {selectedTask && (
        <div className="xl:hidden fixed inset-0 z-40 bg-[#242824]/40 flex justify-end">
          <div className="w-full sm:max-w-md h-full bg-white shadow-xl">
            <TaskDetailPanel
              task={selectedTask}
              members={members}
              currentUserId={user.userId}
              timezone={user.timezone}
              onUpdate={onUpdateTask}
              onDelete={onDeleteTask}
              onNudge={onNudgeTask}
              onClose={onCloseTask}
            />
          </div>
        </div>
      )}

      {/* Mobile Floating Create-Task Button */}
      <button
        type="button"
        onClick={onOpenCreate}
        aria-label="Create task"
        className="lg:hidden fixed right-4 bottom-20 z-30 px-4 py-3.5 rounded-2xl bg-[#244C3A] text-white shadow-lg flex items-center gap-1.5 text-xs font-semibold hover:bg-[#1D3E2F]"
      >
        <Plus className="w-5 h-5" />
        <span>New</span>
      </button>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E4E6DF] px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] grid grid-cols-4">
        {mobileTabs.map((tab) => {
          const active = route === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-medium ${
                active ? 'text-[#244C3A]' : 'text-[#616961]'
              }`}
            >
              {tab.icon}
              <span className="mt-0.5">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
