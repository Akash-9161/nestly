import React from 'react';
import { Activity } from 'lucide-react';
import type { ActivityItem, UserProfile } from '../types/nestly';
import { formatRelativeTime, getInitials } from '../utils/formatters';

interface ActivityViewProps {
  activity: ActivityItem[];
  members: UserProfile[];
  onOpenTask: (taskId: string) => void;
}

export const ActivityView: React.FC<ActivityViewProps> = ({ activity, members, onOpenTask }) => {
  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold text-[#242824]">Household Activity</h1>
        <p className="text-xs text-[#616961] mt-0.5">
          Real-time log of assignments, acceptances, reminders, and completions.
        </p>
      </div>

      {activity.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E4E6DF] p-8 text-center text-xs text-[#616961]">
          <Activity className="w-5 h-5 mx-auto mb-2 text-[#A8BFA8]" />
          No household activity yet.
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-[#E4E6DF] divide-y divide-[#F1F2EC]">
          {activity.map((item) => {
            const actor = members.find((m) => m.userId === item.userId);
            return (
              <div
                key={item.activityId}
                onClick={() => item.taskId && onOpenTask(item.taskId)}
                className={`p-4 flex items-center justify-between gap-3 ${
                  item.taskId ? 'hover:bg-[#FAFBF8] cursor-pointer' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-7 h-7 rounded-full text-[11px] font-semibold text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: actor?.avatarColor || '#244C3A' }}
                  >
                    {getInitials(actor?.name || 'N')}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#242824]">{item.action}</p>
                    <p className="text-[11px] text-[#7D857D] mt-0.5">
                      {new Date(item.timestamp).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] text-[#7D857D] shrink-0">
                  {formatRelativeTime(item.timestamp)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
