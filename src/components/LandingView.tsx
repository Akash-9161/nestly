import React, { useState } from 'react';
import {
  ArrowRight,
  BellRing,
  CalendarCheck2,
  CheckCircle2,
  MessageSquareText,
  Sparkles,
  Users,
} from 'lucide-react';
import { NestlyLogo } from './NestlyLogo';

interface LandingViewProps {
  onNavigateAuth: (mode: 'signup' | 'login') => void;
  onDemoLogin: (persona: 'akash' | 'maya') => Promise<void>;
  firebaseMode: boolean;
  inviteCodeFromUrl: string | null;
}

export const LandingView: React.FC<LandingViewProps> = ({
  onNavigateAuth,
  onDemoLogin,
  firebaseMode,
  inviteCodeFromUrl,
}) => {
  const [demoLoading, setDemoLoading] = useState<'akash' | 'maya' | null>(null);

  const handleDemo = async (persona: 'akash' | 'maya') => {
    setDemoLoading(persona);
    try {
      await onDemoLogin(persona);
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F8F4] text-[#242824] flex flex-col">
      {/* Header */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
        <NestlyLogo size="md" />
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateAuth('login')}
            className="px-3.5 py-2 rounded-xl text-sm font-medium text-[#242824] hover:bg-[#ECEEE8] transition-colors"
          >
            Log in
          </button>
          <button
            type="button"
            onClick={() => onNavigateAuth('signup')}
            className="px-4 py-2 rounded-xl text-sm font-medium bg-[#244C3A] text-white hover:bg-[#1D3E2F] transition-colors shadow-sm"
          >
            Get started
          </button>
        </div>
      </header>

      {inviteCodeFromUrl && (
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6">
          <div className="rounded-2xl bg-[#F2D58A]/45 border border-[#E5C570] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span>
              You were invited to join a household with code{' '}
              <strong className="font-semibold tracking-wider">{inviteCodeFromUrl}</strong>.
            </span>
            <button
              type="button"
              onClick={() => onNavigateAuth('signup')}
              className="px-3 py-1.5 rounded-lg bg-[#244C3A] text-white text-xs font-medium"
            >
              Create account to join
            </button>
          </div>
        </div>
      )}

      {/* Hero */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-10 sm:py-16 grid lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#A8BFA8]/25 border border-[#A8BFA8]/50 text-xs font-medium text-[#244C3A]">
            <Sparkles className="w-3.5 h-3.5" />
            Shared Household Commitments
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#242824] leading-[1.12]">
            Family chats in.
            <br />
            <span className="text-[#244C3A]">To-dos out.</span>
          </h1>

          <p className="text-base sm:text-lg text-[#4D554D] leading-relaxed max-w-xl">
            Stop asking <em>“Did you see my message?”</em> Turn everyday texts about bills,
            groceries, medicines, and bookings into clear shared tasks with smart reminders.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigateAuth('signup')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#244C3A] text-white text-sm font-medium hover:bg-[#1D3E2F] transition-colors shadow-soft"
            >
              Create household
              <ArrowRight className="w-4 h-4" />
            </button>
            {!firebaseMode && (
              <button
                type="button"
                disabled={demoLoading !== null}
                onClick={() => handleDemo('akash')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white border border-[#D8DCD3] text-sm font-medium text-[#242824] hover:border-[#244C3A] transition-colors"
              >
                {demoLoading === 'akash' ? 'Launching demo…' : 'Try live demo (Akash)'}
              </button>
            )}
          </div>

          {!firebaseMode && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#616961]">
              <span>Testing real-time sync between two people?</span>
              <button
                type="button"
                disabled={demoLoading !== null}
                onClick={() => handleDemo('maya')}
                className="underline font-medium text-[#244C3A] hover:text-[#1D3E2F]"
              >
                {demoLoading === 'maya' ? 'Opening…' : 'Sign in as Partner (Maya)'}
              </button>
            </div>
          )}

          {/* Value props */}
          <div className="grid sm:grid-cols-3 gap-3 pt-4">
            <div className="rounded-2xl bg-white border border-[#E4E6DF] p-3.5">
              <MessageSquareText className="w-4 h-4 text-[#244C3A] mb-2" />
              <p className="text-xs font-semibold">Natural language</p>
              <p className="text-[11px] text-[#616961] mt-0.5">
                Type or speak normally; AI extracts date, time & assignee.
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#E4E6DF] p-3.5">
              <Users className="w-4 h-4 text-[#244C3A] mb-2" />
              <p className="text-xs font-semibold">Real-time sync</p>
              <p className="text-[11px] text-[#616961] mt-0.5">
                Assign, accept, reschedule, and stay aligned together.
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#E4E6DF] p-3.5">
              <BellRing className="w-4 h-4 text-[#244C3A] mb-2" />
              <p className="text-xs font-semibold">Smart reminders</p>
              <p className="text-[11px] text-[#616961] mt-0.5">
                Server-side reminders before deadlines & completion alerts.
              </p>
            </div>
          </div>
        </div>

        {/* Conversational -> Structured Preview Card */}
        <div className="lg:col-span-6">
          <div className="rounded-3xl bg-white border border-[#E4E6DF] shadow-soft p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#616961]">
                How Nestly works
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#F2D58A]/50 text-[#4B3A0E] text-[11px] font-medium">
                Gemini AI Extraction
              </span>
            </div>

            <div className="rounded-2xl bg-[#F8F8F4] border border-[#E4E6DF] p-4">
              <p className="text-[11px] font-medium text-[#616961] mb-1">Everyday message</p>
              <p className="text-sm sm:text-base font-medium text-[#242824]">
                “Remind Maya to pay the electricity bill tomorrow at 10 AM.”
              </p>
            </div>

            <div className="flex items-center justify-center">
              <div className="px-3 py-1 rounded-full bg-[#244C3A]/10 text-[#244C3A] text-xs font-medium inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Converted into shared commitment
              </div>
            </div>

            <div className="rounded-2xl border border-[#A8BFA8] bg-[#F8FAF8] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#242824]">Pay electricity bill</h3>
                  <p className="text-xs text-[#616961] mt-0.5">
                    Clear monthly electricity bill before late fee applies.
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#F2D58A]/50 text-[#5D4712] text-[11px] font-medium">
                  Pending
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-xs">
                <div className="rounded-xl bg-white border border-[#E4E6DF] px-3 py-2">
                  <span className="text-[10px] text-[#616961] block">Assigned to</span>
                  <span className="font-medium text-[#242824]">Maya</span>
                </div>
                <div className="rounded-xl bg-white border border-[#E4E6DF] px-3 py-2">
                  <span className="text-[10px] text-[#616961] block">Due</span>
                  <span className="font-medium text-[#242824]">Tomorrow · 10:00 AM</span>
                </div>
                <div className="rounded-xl bg-white border border-[#E4E6DF] px-3 py-2 col-span-2 sm:col-span-1">
                  <span className="text-[10px] text-[#616961] block">Category</span>
                  <span className="font-medium text-[#242824]">Bills · High</span>
                </div>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-[#244C3A] pt-1">
                <CalendarCheck2 className="w-3.5 h-3.5" />
                <span>Maya gets a reminder 30 mins before · Akash is notified when done</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-5 border-t border-[#E4E6DF] flex flex-wrap items-center justify-between gap-3 text-xs text-[#616961]">
        <div className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#244C3A]" />
          Built for couples & households
        </div>
        <span>Nestly · Family chats in. To-dos out.</span>
      </footer>
    </div>
  );
};
