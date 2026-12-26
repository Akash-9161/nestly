import React, { useState } from 'react';
import { Bell, Check, Globe, Loader2 } from 'lucide-react';
import type { ReminderPreferences, UserProfile } from '../types/nestly';
import { requestBrowserNotificationPermission } from '../services/webNotifications';
import { NestlyLogo } from './NestlyLogo';

interface OnboardingViewProps {
  user: UserProfile;
  onComplete: (patch: {
    name: string;
    timezone: string;
    onboardingCompleted: boolean;
    reminderPreferences: Partial<ReminderPreferences>;
  }) => Promise<void>;
}

const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Australia/Sydney',
  'UTC',
];

export const OnboardingView: React.FC<OnboardingViewProps> = ({ user, onComplete }) => {
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || user.timezone;
  const tzOptions = Array.from(new Set([detectedTz, ...COMMON_TIMEZONES]));

  const [name, setName] = useState(user.name);
  const [timezone, setTimezone] = useState(user.timezone || detectedTz);
  const [leadMinutes, setLeadMinutes] = useState(user.reminderPreferences.leadMinutes || 30);
  const [permState, setPermState] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported',
  );
  const [saving, setSaving] = useState(false);

  const handleEnableNotifications = async () => {
    const res = await requestBrowserNotificationPermission();
    setPermState(res);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onComplete({
        name: name.trim() || user.name,
        timezone,
        onboardingCompleted: true,
        reminderPreferences: {
          ...user.reminderPreferences,
          leadMinutes,
          browserPushEnabled: permState === 'granted',
        },
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F8F4] flex flex-col justify-center px-4 py-8">
      <div className="max-w-lg w-full mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <NestlyLogo size="sm" />
          <span className="text-xs font-medium text-[#616961]">Step 1 of 2 · Profile</span>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-3xl bg-white border border-[#E4E6DF] shadow-soft p-6 sm:p-8 space-y-5"
        >
          <div>
            <h1 className="text-xl font-semibold text-[#242824]">Personalize your reminders</h1>
            <p className="text-xs text-[#616961] mt-1">
              Nestly uses your local timezone so phrases like “tomorrow at 8 AM” convert accurately.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#242824] mb-1.5">Display name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DCD3] bg-[#FCFDFB] text-sm focus:outline-none focus:ring-2 focus:ring-[#244C3A]/20 focus:border-[#244C3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#242824] mb-1.5">
              <span className="inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#244C3A]" />
                Local timezone
              </span>
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DCD3] bg-[#FCFDFB] text-sm focus:outline-none focus:ring-2 focus:ring-[#244C3A]/20 focus:border-[#244C3A]"
            >
              {tzOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#242824] mb-1.5">
              Default reminder before deadline
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[15, 30, 60, 120].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setLeadMinutes(mins)}
                  className={`py-2 rounded-xl text-xs font-medium border transition-colors ${
                    leadMinutes === mins
                      ? 'bg-[#244C3A] text-white border-[#244C3A]'
                      : 'bg-white text-[#242824] border-[#D8DCD3] hover:border-[#244C3A]'
                  }`}
                >
                  {mins >= 60 ? `${mins / 60} hr` : `${mins} min`}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[#F8F8F4] border border-[#E4E6DF] p-4 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Bell className="w-4 h-4 text-[#244C3A] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-medium text-[#242824]">Browser notifications</p>
                <p className="text-[11px] text-[#616961]">
                  {permState === 'granted'
                    ? 'Enabled for this device.'
                    : permState === 'unsupported'
                      ? 'Not supported on this browser; in-app notifications still work.'
                      : permState === 'denied'
                        ? 'Blocked in browser settings; in-app alerts remain active.'
                        : 'Get alerted when your partner assigns or completes a task.'}
                </p>
              </div>
            </div>
            {permState === 'granted' ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#244C3A] shrink-0">
                <Check className="w-4 h-4" />
                On
              </span>
            ) : (
              permState === 'default' && (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#D8DCD3] text-xs font-medium hover:border-[#244C3A] shrink-0"
                >
                  Enable
                </button>
              )
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-xl bg-[#244C3A] text-white text-sm font-medium hover:bg-[#1D3E2F] transition-colors flex items-center justify-center gap-2"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Continue to Household Setup
          </button>
        </form>
      </div>
    </div>
  );
};
