import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { AITaskCreator } from './components/AITaskCreator';
import { ActivityView } from './components/ActivityView';
import { AppShell, type AppRoute } from './components/AppShell';
import { AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import { HouseholdSetupView } from './components/HouseholdSetupView';
import { LandingView } from './components/LandingView';
import { MembersView } from './components/MembersView';
import { NotificationsView } from './components/NotificationsView';
import { OnboardingView } from './components/OnboardingView';
import { SettingsView } from './components/SettingsView';
import { dataClient, type CreateTaskPayload, type UpdateTaskPayload } from './services/dataClient';
import { usePwaStatus } from './services/pwa';
import { showLocalBrowserNotification } from './services/webNotifications';
import type { HouseholdSnapshot, Task, TaskStatus } from './types/nestly';

interface ToastState {
  message: string;
  undoLabel?: string;
  onUndo?: () => Promise<void>;
}

export function App() {
  const [snapshot, setSnapshot] = useState<HouseholdSnapshot | null>(null);
  const [booting, setBooting] = useState(true);
  const [authScreen, setAuthScreen] = useState<'landing' | 'signup' | 'login'>('landing');
  const [route, setRoute] = useState<AppRoute>('home');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [prefillText, setPrefillText] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const pwa = usePwaStatus();
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const handledShareRef = useRef(false);

  const inviteCodeFromUrl = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const code = new URLSearchParams(window.location.search).get('invite');
    return code ? code.trim().toUpperCase() : null;
  }, []);

  const showToast = useCallback((nextToast: ToastState | string) => {
    const obj: ToastState =
      typeof nextToast === 'string' ? { message: nextToast } : nextToast;
    setToast(obj);
    setTimeout(
      () => setToast((curr) => (curr?.message === obj.message ? null : curr)),
      4500,
    );
  }, []);

  const applySnapshot = useCallback((next: HouseholdSnapshot, notifyNew = false) => {
    if (notifyNew) {
      for (const n of next.notifications) {
        if (!n.read && !seenNotifIdsRef.current.has(n.notificationId)) {
          showLocalBrowserNotification(n.title, n.message);
        }
      }
    }
    seenNotifIdsRef.current = new Set(next.notifications.map((n) => n.notificationId));
    setSnapshot(next);
  }, []);

  // Restore session on load
  useEffect(() => {
    let active = true;
    async function restore() {
      if (!dataClient.hasSession()) {
        if (active) setBooting(false);
        return;
      }
      try {
        const snap = await dataClient.getSnapshot();
        if (active) applySnapshot(snap, false);
      } catch {
        await dataClient.logout();
      } finally {
        if (active) setBooting(false);
      }
    }
    restore();
    return () => {
      active = false;
    };
  }, [applySnapshot]);

  // Real-time subscription
  useEffect(() => {
    if (!snapshot?.user.userId) return;
    const unsubscribe = dataClient.subscribe((next) => {
      applySnapshot(next, true);
    });
    return unsubscribe;
  }, [snapshot?.user.userId, applySnapshot]);

  // Handle PWA Share Target (?share=1&text=...) & Shortcuts (?action=new / ?view=tasks)
  useEffect(() => {
    if (!snapshot?.household || handledShareRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedText = [params.get('title'), params.get('text'), params.get('url')]
      .filter(Boolean)
      .join(' ')
      .trim();

    if (params.get('share') === '1' && sharedText) {
      handledShareRef.current = true;
      setPrefillText(sharedText);
      setCreateModalOpen(true);
      window.history.replaceState({}, '', '/');
    } else if (params.get('action') === 'new') {
      handledShareRef.current = true;
      setCreateModalOpen(true);
      window.history.replaceState({}, '', '/');
    } else if (params.get('view') === 'tasks') {
      handledShareRef.current = true;
      setRoute('tasks');
      window.history.replaceState({}, '', '/');
    }
  }, [snapshot?.household]);

  // Global keyboard shortcut: Cmd/Ctrl + K opens task creator
  useEffect(() => {
    if (!snapshot?.household) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPrefillText(null);
        setCreateModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snapshot?.household]);

  const selectedTask = useMemo(() => {
    if (!snapshot || !selectedTaskId) return null;
    return snapshot.tasks.find((t) => t.taskId === selectedTaskId) || null;
  }, [snapshot, selectedTaskId]);

  const handleToggleComplete = async (task: Task) => {
    const previousStatus: TaskStatus = task.status;
    const nextStatus: TaskStatus = previousStatus === 'completed' ? 'pending' : 'completed';
    try {
      const res = await dataClient.updateTask(task.taskId, { status: nextStatus });
      applySnapshot(res.snapshot);
      showToast({
        message:
          nextStatus === 'completed'
            ? `Completed “${task.title}”`
            : `Reopened “${task.title}”`,
        undoLabel: 'Undo',
        onUndo: async () => {
          const undoRes = await dataClient.updateTask(task.taskId, { status: previousStatus });
          applySnapshot(undoRes.snapshot);
          setToast(null);
        },
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update task');
    }
  };

  const handleAcceptTask = async (task: Task) => {
    try {
      const res = await dataClient.updateTask(task.taskId, { status: 'accepted' });
      applySnapshot(res.snapshot);
      showToast(`Accepted “${task.title}”`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not accept task');
    }
  };

  const handleNudgeTask = async (taskId: string) => {
    try {
      const next = await dataClient.nudgeTask(taskId);
      applySnapshot(next);
      showToast('Friendly nudge sent');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send nudge');
    }
  };

  const handleUpdateTask = async (taskId: string, patch: UpdateTaskPayload) => {
    const res = await dataClient.updateTask(taskId, patch);
    applySnapshot(res.snapshot);
  };

  const handleDeleteTask = async (taskId: string) => {
    const next = await dataClient.deleteTask(taskId);
    applySnapshot(next);
    setSelectedTaskId(null);
    showToast('Task deleted');
  };

  const handleCreateTasks = async (payloads: CreateTaskPayload[]) => {
    let latestSnap: HouseholdSnapshot | null = null;
    let lastTaskId: string | null = null;
    for (const p of payloads) {
      const res = await dataClient.createTask(p);
      latestSnap = res.snapshot;
      lastTaskId = res.task.taskId;
    }
    if (latestSnap) applySnapshot(latestSnap);
    if (lastTaskId) setSelectedTaskId(lastTaskId);
    showToast(
      payloads.length > 1
        ? `Saved ${payloads.length} shared tasks`
        : `Saved “${payloads[0].title}”`,
    );
  };

  const openCreator = (initial?: string) => {
    setPrefillText(initial || null);
    setCreateModalOpen(true);
  };

  const handleLogout = async () => {
    await dataClient.logout();
    setSnapshot(null);
    setSelectedTaskId(null);
    setRoute('home');
    setAuthScreen('landing');
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F8F8F4] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-[#4D554D]">
          <Loader2 className="w-4 h-4 animate-spin text-[#244C3A]" />
          Loading Nestly…
        </div>
      </div>
    );
  }

  // Screen 1 & 2: Unauthenticated
  if (!snapshot) {
    if (authScreen === 'landing') {
      return (
        <LandingView
          firebaseMode={dataClient.mode === 'firebase'}
          inviteCodeFromUrl={inviteCodeFromUrl}
          onNavigateAuth={(mode) => setAuthScreen(mode)}
          onDemoLogin={async (persona) => {
            const snap = await dataClient.demoLogin(persona);
            applySnapshot(snap);
          }}
        />
      );
    }
    return (
      <AuthView
        initialMode={authScreen}
        firebaseMode={dataClient.mode === 'firebase'}
        onBack={() => setAuthScreen('landing')}
        onSignup={async (params) => {
          const snap = await dataClient.signup(params);
          applySnapshot(snap);
        }}
        onLogin={async (params) => {
          const snap = await dataClient.login(params);
          applySnapshot(snap);
        }}
        onDemoLogin={async (persona) => {
          const snap = await dataClient.demoLogin(persona);
          applySnapshot(snap);
        }}
      />
    );
  }

  // Screen 3: Onboarding
  if (!snapshot.user.onboardingCompleted && !snapshot.household) {
    return (
      <OnboardingView
        user={snapshot.user}
        onComplete={async (patch) => {
          const next = await dataClient.updateProfile(patch);
          applySnapshot(next);
        }}
      />
    );
  }

  // Screen 4: Create or Join Household
  if (!snapshot.household) {
    return (
      <HouseholdSetupView
        userName={snapshot.user.name}
        initialInviteCode={inviteCodeFromUrl}
        onCreateHousehold={async (params) => {
          const next = await dataClient.createHousehold(params);
          applySnapshot(next);
          if (typeof window !== 'undefined' && window.location.search.includes('invite=')) {
            window.history.replaceState({}, '', '/');
          }
        }}
        onJoinHousehold={async (code) => {
          const next = await dataClient.joinHousehold(code);
          applySnapshot(next);
          if (typeof window !== 'undefined' && window.location.search.includes('invite=')) {
            window.history.replaceState({}, '', '/');
          }
        }}
        onLogout={handleLogout}
      />
    );
  }

  const unreadNotifications = snapshot.notifications.filter((n) => !n.read).length;

  return (
    <>
      <AppShell
        route={route}
        onNavigate={(r) => setRoute(r)}
        user={snapshot.user}
        householdName={snapshot.household.householdName}
        unreadNotifications={unreadNotifications}
        selectedTask={selectedTask}
        members={snapshot.members}
        pwa={pwa}
        onCloseTask={() => setSelectedTaskId(null)}
        onUpdateTask={handleUpdateTask}
        onDeleteTask={handleDeleteTask}
        onNudgeTask={handleNudgeTask}
        onOpenCreate={() => openCreator()}
      >
        {(route === 'home' || route === 'tasks') && (
          <DashboardView
            currentUser={snapshot.user}
            householdName={snapshot.household.householdName}
            members={snapshot.members}
            tasks={snapshot.tasks}
            activity={snapshot.activity}
            selectedTaskId={selectedTaskId}
            tasksOnlyMode={route === 'tasks'}
            onSelectTask={(t) => setSelectedTaskId(t.taskId)}
            onToggleComplete={handleToggleComplete}
            onAcceptTask={handleAcceptTask}
            onNudgeTask={(t) => handleNudgeTask(t.taskId)}
            onOpenCreate={openCreator}
            onOpenActivity={() => setRoute('activity')}
          />
        )}

        {route === 'notifications' && (
          <NotificationsView
            notifications={snapshot.notifications}
            onMarkRead={async (id) => {
              const next = await dataClient.markNotificationRead(id);
              applySnapshot(next);
            }}
            onMarkAllRead={async () => {
              const next = await dataClient.markAllNotificationsRead();
              applySnapshot(next);
            }}
            onOpenTask={(taskId) => {
              setSelectedTaskId(taskId);
              setRoute('home');
            }}
          />
        )}

        {route === 'activity' && (
          <ActivityView
            activity={snapshot.activity}
            members={snapshot.members}
            onOpenTask={(taskId) => {
              setSelectedTaskId(taskId);
              setRoute('home');
            }}
          />
        )}

        {route === 'members' && (
          <MembersView
            household={snapshot.household}
            members={snapshot.members}
            tasks={snapshot.tasks}
            currentUserId={snapshot.user.userId}
          />
        )}

        {route === 'settings' && (
          <SettingsView
            user={snapshot.user}
            capabilities={snapshot.capabilities}
            pwa={pwa}
            onUpdateProfile={async (patch) => {
              const next = await dataClient.updateProfile(patch);
              applySnapshot(next);
              showToast('Settings saved');
            }}
            onResetDemo={async () => {
              const next = await dataClient.resetDemo();
              applySnapshot(next);
              setSelectedTaskId(null);
              setRoute('home');
              showToast('Demo household reset');
            }}
            onLogout={handleLogout}
          />
        )}
      </AppShell>

      {createModalOpen && (
        <AITaskCreator
          currentUser={snapshot.user}
          members={snapshot.members}
          geminiConfigured={snapshot.capabilities.geminiConfigured}
          initialText={prefillText}
          onExtract={(msg, tz) => dataClient.extractTask(msg, tz)}
          onSaveTasks={handleCreateTasks}
          onClose={() => {
            setCreateModalOpen(false);
            setPrefillText(null);
          }}
        />
      )}

      {toast && (
        <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#242824] text-white text-xs font-medium shadow-lg flex items-center gap-3">
          <span>{toast.message}</span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={() => toast.onUndo?.()}
              className="inline-flex items-center gap-1 text-[#F2D58A] hover:underline font-semibold"
            >
              <RotateCcw className="w-3 h-3" />
              {toast.undoLabel || 'Undo'}
            </button>
          )}
        </div>
      )}
    </>
  );
}

export default App;
