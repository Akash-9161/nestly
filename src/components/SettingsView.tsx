import React, { useState } from 'react';
import {
  Bell,
  Check,
  Download,
  Globe,
  Loader2,
  LogOut,
  RotateCcw,
  Server,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import type { HouseholdSnapshot, ReminderPreferences, UserProfile } from '../types/nestly';
import {
  getNotificationPermission,
  requestBrowserNotificationPermission,
  showLocalBrowserNotification,
} from '../services/webNotifications';

interface SettingsViewProps {
  user: UserProfile;
  capabilities: HouseholdSnapshot['capabilities'];
  pwa: {
    canInstall: boolean;
    isInstalled: boolean;
    isIosSafari: boolean;
    promptInstall: () => Promise<boolean>;
  };
  onUpdateProfile: (patch: {
    name?: string;
    timezone?: string;
    reminderPreferences?: Partial<ReminderPreferences>;
  }) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onLogout: () => Promise<void>;
}

const TIMEZONES = [
  'Asia/Kolkata',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Australia/Sydney',
  'UTC',
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  capabilities,
  pwa,
  onUpdateProfile,
  onResetDemo,
  onLogout,
}) => {
  const [name, setName] = useState(user.name);
  const [timezone, setTimezone] = useState(user.timezone);
  const [prefs, setPrefs] = useState<ReminderPreferences>(user.reminderPreferences);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [permState, setPermState] = useState(getNotificationPermission());
  const [resetting, setResetting] = useState(false);

  const tzList = Array.from(new Set([user.timezone, ...TIMEZONES]));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateProfile({
        name: name.trim() || user.name,
        timezone,
        reminderPreferences: prefs,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleTestNotification = async () => {
    const perm = await requestBrowserNotificationPermission();
    setPermState(perm);
    if (perm === 'granted') {
      showLocalBrowserNotification('Nestly test reminder', 'Push notifications are working!');
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-xl font-semibold text-[#242824]">Settings & Profile</h1>
        <p className="text-xs text-[#616961] mt-0.5">
          Manage your profile, timezone, web-app install, and reminder preferences.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl bg-white border border-[#E4E6DF] p-5 space-y-5 shadow-card"
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#242824] mb-1.5">Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#D8DCD3] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#242824] mb-1.5">Email</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full px-3.5 py-2 rounded-xl border border-[#ECEEE8] bg-[#F8F8F4] text-sm text-[#616961]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#242824] mb-1.5">
            <span className="inline-flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#244C3A]" />
              Timezone
            </span>
          </label>
          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-[#D8DCD3] text-sm bg-white"
          >
            {tzList.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>

        <div className="pt-3 border-t border-[#ECEEE8] space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#242824]">
            <Bell className="w-3.5 h-3.5 text-[#244C3A]" />
            Reminder Preferences
          </div>

          <label className="flex items-center justify-between text-xs py-1">
            <span>Enable reminders & alerts</span>
            <input
              type="checkbox"
              checked={prefs.enabled}
              onChange={(e) => setPrefs((p) => ({ ...p, enabled: e.target.checked }))}
              className="w-4 h-4 accent-[#244C3A]"
            />
          </label>

          <label className="flex items-center justify-between text-xs py-1">
            <span>Notify when a task is assigned to me</span>
            <input
              type="checkbox"
              checked={prefs.notifyOnAssignment}
              onChange={(e) => setPrefs((p) => ({ ...p, notifyOnAssignment: e.target.checked }))}
              className="w-4 h-4 accent-[#244C3A]"
            />
          </label>

          <label className="flex items-center justify-between text-xs py-1">
            <span>Notify when my assigned task is completed</span>
            <input
              type="checkbox"
              checked={prefs.notifyOnCompletion}
              onChange={(e) => setPrefs((p) => ({ ...p, notifyOnCompletion: e.target.checked }))}
              className="w-4 h-4 accent-[#244C3A]"
            />
          </label>

          <label className="flex items-center justify-between text-xs py-1">
            <span>Notify when a task becomes overdue</span>
            <input
              type="checkbox"
              checked={prefs.notifyOnOverdue}
              onChange={(e) => setPrefs((p) => ({ ...p, notifyOnOverdue: e.target.checked }))}
              className="w-4 h-4 accent-[#244C3A]"
            />
          </label>

          <div className="flex items-center justify-between text-xs pt-1">
            <span>Lead time before deadline</span>
            <select
              value={prefs.leadMinutes}
              onChange={(e) => setPrefs((p) => ({ ...p, leadMinutes: Number(e.target.value) }))}
              className="px-2.5 py-1.5 rounded-lg border border-[#D8DCD3] bg-white text-xs"
            >
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>1 hour</option>
              <option value={120}>2 hours</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={handleTestNotification}
            className="px-3 py-2 rounded-xl border border-[#D8DCD3] text-xs font-medium hover:border-[#244C3A]"
          >
            Test device alert ({permState})
          </button>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#244C3A] text-white text-xs font-medium hover:bg-[#1D3E2F] inline-flex items-center gap-1.5"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : savedNotice ? (
              <Check className="w-3.5 h-3.5" />
            ) : null}
            {savedNotice ? 'Saved' : 'Save preferences'}
          </button>
        </div>
      </form>

      {/* Install as Web App (PWA) */}
      <div className="rounded-2xl bg-white border border-[#E4E6DF] p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-[#242824]">
            <Smartphone className="w-3.5 h-3.5 text-[#244C3A]" />
            Web App & Mobile Install (PWA)
          </div>
          {pwa.isInstalled && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-medium">
              Installed
            </span>
          )}
        </div>
        <p className="text-[#616961] leading-relaxed">
          {pwa.isInstalled
            ? 'Nestly is running in standalone app mode. On Android, you can also share messages from WhatsApp or SMS directly to Nestly.'
            : pwa.canInstall
              ? 'Install Nestly to your dock or home screen to launch without browser chrome and receive OS share-sheet messages.'
              : pwa.isIosSafari
                ? 'On iOS Safari, tap the Share icon at the bottom of your screen and choose “Add to Home Screen” to install Nestly.'
                : 'Use Chrome, Edge, or Safari (“Add to Home Screen”) to install Nestly as a standalone app.'}
        </p>
        {pwa.canInstall && (
          <button
            type="button"
            onClick={() => pwa.promptInstall()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#244C3A] text-white text-xs font-medium hover:bg-[#1D3E2F]"
          >
            <Download className="w-3.5 h-3.5" />
            Install Nestly App
          </button>
        )}
      </div>

      {/* Environment & Diagnostics */}
      <div className="rounded-2xl bg-white border border-[#E4E6DF] p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-[#242824]">
          <Server className="w-3.5 h-3.5 text-[#244C3A]" />
          System Status
        </div>
        <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-xl bg-[#F8F8F4] px-3 py-2">
            <span className="text-[#616961] block">Backend mode</span>
            <span className="font-medium text-[#242824]">
              {capabilities.mode === 'firebase'
                ? 'Firebase (Firestore + Cloud Functions)'
                : 'Local Server (SQLite + SSE + Scheduler)'}
            </span>
          </div>
          <div className="rounded-xl bg-[#F8F8F4] px-3 py-2">
            <span className="text-[#616961] block">AI Extraction Engine</span>
            <span className="font-medium text-[#242824] inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#244C3A]" />
              {capabilities.geminiConfigured
                ? 'Gemini API connected'
                : 'Local NLP fallback (add GEMINI_API_KEY)'}
            </span>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {capabilities.mode === 'local-server' && (
          <button
            type="button"
            disabled={resetting}
            onClick={async () => {
              setResetting(true);
              try {
                await onResetDemo();
              } finally {
                setResetting(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8DCD3] bg-white text-xs font-medium text-[#242824] hover:border-[#244C3A]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {resetting ? 'Resetting demo…' : 'Reset demo household'}
          </button>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 text-xs font-medium text-rose-800 hover:bg-rose-100 ml-auto"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );
};
