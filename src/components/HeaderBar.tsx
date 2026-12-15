import type { User } from 'firebase/auth';
import { LogOut, User as UserIcon } from 'lucide-react';

export type AppTab = 'capture' | 'briefings' | 'quiz' | 'library';

interface HeaderBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  user: User | null;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'capture', label: 'Capture' },
  { id: 'briefings', label: 'Briefings' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'library', label: 'Library' },
];

export function HeaderBar({
  activeTab,
  onSelectTab,
  user,
  authBusy,
  onSignIn,
  onSignOut,
}: HeaderBarProps) {
  return (
    <header className="sticky top-0 z-30 liquid-glass border-b border-slate-200/70 dark:border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#capture"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab('capture');
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          Lumina Audio
        </a>

        {/* Zone 2: Clean Text Navigation Links */}
        <nav
          aria-label="Primary workspace navigation"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-sky-700 dark:bg-sky-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Auth Action */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              disabled={authBusy}
              aria-label={`Sign out ${user.displayName || user.email || 'user'}`}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/5 hover:bg-slate-900/10 dark:bg-white/10 dark:hover:bg-white/15 text-slate-900 dark:text-slate-100 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[40px]"
            >
              <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="max-w-[120px] truncate">
                {user.displayName || user.email || 'Account'}
              </span>
              <LogOut className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authBusy}
              className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[40px] disabled:opacity-60"
            >
              {authBusy ? 'Signing in...' : 'Sign in with Google'}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
