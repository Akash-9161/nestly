import React, { useState } from 'react';
import { Home, KeyRound, Loader2, LogOut, Users } from 'lucide-react';
import { NestlyLogo } from './NestlyLogo';

interface HouseholdSetupViewProps {
  userName: string;
  initialInviteCode: string | null;
  onCreateHousehold: (params: {
    householdName: string;
    groupType: 'couple' | 'family' | 'event';
  }) => Promise<void>;
  onJoinHousehold: (inviteCode: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

export const HouseholdSetupView: React.FC<HouseholdSetupViewProps> = ({
  userName,
  initialInviteCode,
  onCreateHousehold,
  onJoinHousehold,
  onLogout,
}) => {
  const [tab, setTab] = useState<'create' | 'join'>(initialInviteCode ? 'join' : 'create');
  const [householdName, setHouseholdName] = useState('Our Home');
  const [groupType, setGroupType] = useState<'couple' | 'family' | 'event'>('couple');
  const [inviteCode, setInviteCode] = useState(initialInviteCode || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await onCreateHousehold({ householdName: householdName.trim(), groupType });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create household.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await onJoinHousehold(inviteCode.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join household.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F8F4] flex flex-col justify-center px-4 py-8">
      <div className="max-w-lg w-full mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <NestlyLogo size="sm" />
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs text-[#616961] hover:text-[#242824]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>

        <div className="rounded-3xl bg-white border border-[#E4E6DF] shadow-soft p-6 sm:p-8 space-y-5">
          <div>
            <h1 className="text-xl font-semibold text-[#242824]">
              Hi {userName}, set up your shared space
            </h1>
            <p className="text-xs text-[#616961] mt-1">
              Every household gets a private task board, invite link, and real-time activity feed.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F5F0]">
            <button
              type="button"
              onClick={() => {
                setTab('create');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'create' ? 'bg-white text-[#242824] shadow-sm' : 'text-[#616961]'
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              Create household
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('join');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'join' ? 'bg-white text-[#242824] shadow-sm' : 'text-[#616961]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Join with code
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          {tab === 'create' ? (
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#242824] mb-1.5">
                  Household name
                </label>
                <input
                  type="text"
                  required
                  value={householdName}
                  onChange={(e) => setHouseholdName(e.target.value)}
                  placeholder="Our Home"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DCD3] bg-[#FCFDFB] text-sm focus:outline-none focus:ring-2 focus:ring-[#244C3A]/20 focus:border-[#244C3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#242824] mb-1.5">
                  Group type
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'couple', label: 'Couple' },
                    { id: 'family', label: 'Family' },
                    { id: 'event', label: 'Event Group' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setGroupType(opt.id as 'couple' | 'family' | 'event')}
                      className={`py-2 px-2 rounded-xl border text-xs font-medium transition-colors ${
                        groupType === opt.id
                          ? 'bg-[#244C3A] text-white border-[#244C3A]'
                          : 'bg-white text-[#242824] border-[#D8DCD3] hover:border-[#244C3A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-[#244C3A] text-white text-sm font-medium hover:bg-[#1D3E2F] transition-colors flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Create & get invite code
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#242824] mb-1.5">
                  Partner’s invite code
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-[#7D857D] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="e.g. HOME24"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#D8DCD3] bg-[#FCFDFB] text-sm tracking-wider uppercase focus:outline-none focus:ring-2 focus:ring-[#244C3A]/20 focus:border-[#244C3A]"
                  />
                </div>
                <p className="text-[11px] text-[#616961] mt-1.5">
                  Tip: In demo mode, use <span className="font-semibold">HOME24</span> to join “Our Home”.
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-[#244C3A] text-white text-sm font-medium hover:bg-[#1D3E2F] transition-colors flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Join household
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
