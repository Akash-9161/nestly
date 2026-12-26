import React, { useState } from 'react';
import { Check, Copy, Link2, ShieldCheck, UserPlus, Users } from 'lucide-react';
import type { Household, Task, UserProfile } from '../types/nestly';
import { getInitials } from '../utils/formatters';

interface MembersViewProps {
  household: Household;
  members: UserProfile[];
  tasks: Task[];
  currentUserId: string;
}

export const MembersView: React.FC<MembersViewProps> = ({
  household,
  members,
  tasks,
  currentUserId,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?invite=${household.inviteCode}`
      : `/?invite=${household.inviteCode}`;

  const copyText = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      }
    } catch {
      // Fallback: ignore if clipboard unavailable
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold text-[#242824]">{household.householdName}</h1>
        <p className="text-xs text-[#616961] mt-0.5">
          {members.length} household {members.length === 1 ? 'member' : 'members'} · Private shared
          workspace
        </p>
      </div>

      {/* Invite Card */}
      <div className="rounded-2xl bg-white border border-[#E4E6DF] p-5 space-y-4 shadow-card">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#244C3A]/10 text-[#244C3A] flex items-center justify-center shrink-0">
            <UserPlus className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#242824]">Invite your partner or family</h2>
            <p className="text-xs text-[#616961] mt-0.5">
              Share this invite code or link so they can join “{household.householdName}” and sync
              tasks in real time.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="rounded-xl bg-[#F8F8F4] border border-[#E4E6DF] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#616961] block">
                Invite code
              </span>
              <span className="text-base font-semibold tracking-widest text-[#244C3A]">
                {household.inviteCode}
              </span>
            </div>
            <button
              type="button"
              onClick={() => copyText(household.inviteCode, 'code')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#D8DCD3] text-xs font-medium hover:border-[#244C3A]"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-[#244C3A]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCode ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="rounded-xl bg-[#F8F8F4] border border-[#E4E6DF] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] uppercase tracking-wider text-[#616961] block">
                Invite link
              </span>
              <span className="text-xs text-[#242824] truncate block">{inviteUrl}</span>
            </div>
            <button
              type="button"
              onClick={() => copyText(inviteUrl, 'link')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#D8DCD3] text-xs font-medium hover:border-[#244C3A] shrink-0"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-[#244C3A]" /> : <Link2 className="w-3.5 h-3.5" />}
              {copiedLink ? 'Copied' : 'Copy link'}
            </button>
          </div>
        </div>
      </div>

      {/* Member Cards */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#616961]">
          <Users className="w-3.5 h-3.5" />
          Members
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          {members.map((member) => {
            const openCount = tasks.filter(
              (t) => t.assignedTo === member.userId && t.status !== 'completed',
            ).length;
            const doneCount = tasks.filter(
              (t) => t.assignedTo === member.userId && t.status === 'completed',
            ).length;
            const isCreator = member.userId === household.createdBy;
            return (
              <div
                key={member.userId}
                className="rounded-2xl bg-white border border-[#E4E6DF] p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-10 h-10 rounded-full text-sm font-semibold text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: member.avatarColor || '#244C3A' }}
                  >
                    {getInitials(member.name)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-[#242824] truncate">
                        {member.name}
                      </p>
                      {member.userId === currentUserId && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#ECEEE8] text-[#454D45] font-medium">
                          You
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#616961] truncate">{member.email}</p>
                    <p className="text-[11px] text-[#7D857D] mt-0.5">
                      {openCount} active · {doneCount} completed
                    </p>
                  </div>
                </div>
                {isCreator && (
                  <span
                    title="Household organizer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4F5F0] text-[10px] font-medium text-[#244C3A] shrink-0"
                  >
                    <ShieldCheck className="w-3 h-3" />
                    Admin
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
