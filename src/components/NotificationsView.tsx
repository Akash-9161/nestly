import React, { useState } from 'react';
import { Bell, BellOff, CheckCheck, Circle } from 'lucide-react';
import type { AppNotification } from '../types/nestly';
import {
  getNotificationPermission,
  requestBrowserNotificationPermission,
  type NotificationPermissionState,
} from '../services/webNotifications';
import { formatRelativeTime } from '../utils/formatters';

interface NotificationsViewProps {
  notifications: AppNotification[];
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onOpenTask: (taskId: string) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onOpenTask,
}) => {
  const [filterUnread, setFilterUnread] = useState(false);
  const [perm, setPerm] = useState<NotificationPermissionState>(getNotificationPermission());

  const unreadCount = notifications.filter((n) => !n.read).length;
  const visible = filterUnread ? notifications.filter((n) => !n.read) : notifications;

  const handleEnablePush = async () => {
    const res = await requestBrowserNotificationPermission();
    setPerm(res);
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#242824]">Notifications</h1>
          <p className="text-xs text-[#616961] mt-0.5">
            {unreadCount > 0 ? `${unreadCount} unread reminders & updates` : 'All caught up'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterUnread((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
              filterUnread
                ? 'bg-[#244C3A] text-white border-[#244C3A]'
                : 'bg-white text-[#454D45] border-[#E4E6DF]'
            }`}
          >
            Unread only
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E4E6DF] text-xs font-medium text-[#244C3A] hover:border-[#244C3A]"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </button>
          )}
        </div>
      </div>

      {/* Browser Push Permission Banner */}
      <div className="rounded-2xl bg-white border border-[#E4E6DF] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          {perm === 'granted' ? (
            <Bell className="w-4 h-4 text-[#244C3A] mt-0.5 shrink-0" />
          ) : (
            <BellOff className="w-4 h-4 text-[#616961] mt-0.5 shrink-0" />
          )}
          <div>
            <p className="text-xs font-semibold text-[#242824]">
              {perm === 'granted'
                ? 'Device notifications are active'
                : perm === 'unsupported'
                  ? 'Push notifications unsupported in this browser'
                  : perm === 'denied'
                    ? 'Browser notifications are blocked'
                    : 'Enable browser notifications'}
            </p>
            <p className="text-[11px] text-[#616961] mt-0.5">
              {perm === 'granted'
                ? 'You will receive alerts for assignments, upcoming deadlines, and completions.'
                : perm === 'denied'
                  ? 'Allow notifications in your browser site settings to receive push alerts.'
                  : 'Server-side scheduled reminders always appear here in your inbox.'}
            </p>
          </div>
        </div>
        {perm === 'default' && (
          <button
            type="button"
            onClick={handleEnablePush}
            className="px-3.5 py-1.5 rounded-xl bg-[#244C3A] text-white text-xs font-medium"
          >
            Allow alerts
          </button>
        )}
      </div>

      {/* List */}
      <div className="space-y-2">
        {visible.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E4E6DF] p-8 text-center text-xs text-[#616961]">
            No notifications to show.
          </div>
        ) : (
          visible.map((notif) => (
            <div
              key={notif.notificationId}
              onClick={async () => {
                if (!notif.read) await onMarkRead(notif.notificationId);
                if (notif.taskId) onOpenTask(notif.taskId);
              }}
              className={`rounded-2xl border p-4 cursor-pointer transition-colors flex items-start justify-between gap-3 ${
                notif.read
                  ? 'bg-white border-[#E4E6DF] opacity-80'
                  : 'bg-[#F8FAF8] border-[#A8BFA8] shadow-card'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <span className="mt-1.5 shrink-0">
                  {!notif.read ? (
                    <Circle className="w-2.5 h-2.5 fill-[#244C3A] text-[#244C3A]" />
                  ) : (
                    <Circle className="w-2.5 h-2.5 text-[#D0D5CC]" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#242824]">{notif.title}</p>
                  <p className="text-xs text-[#454D45] mt-0.5">{notif.message}</p>
                </div>
              </div>
              <span className="text-[11px] text-[#7D857D] shrink-0">
                {formatRelativeTime(notif.sentAt || notif.scheduledAt)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
