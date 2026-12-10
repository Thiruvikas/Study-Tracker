/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  History,
  LayoutDashboard,
  Menu,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type { AppSettings, DashboardPayload, ModuleId } from './shared/types';
import { api } from './lib/api';
import { formatHMS, getTodayLocalDate } from './lib/format';
import { computeElapsedSeconds } from './components/TimerWidget';
import { DashboardView } from './views/DashboardView';
import { StudyTimerView } from './views/StudyTimerView';
import { StudyHistoryView } from './views/StudyHistoryView';
import { SubjectTrackerView } from './views/SubjectTrackerView';
import { DailyTasksView } from './views/DailyTasksView';
import { LearningJournalView } from './views/LearningJournalView';
import { StudyCalendarView } from './views/StudyCalendarView';
import { AnalyticsView } from './views/AnalyticsView';
import { ExportDataView } from './views/ExportDataView';
import { SettingsView } from './views/SettingsView';

const DEFAULT_CLIENT_SETTINGS: AppSettings = {
  daily_target_hours: 14,
  weekly_target_hours: 98,
  min_productive_hours: 8,
  activity_categories: [
    'Recorded Lecture',
    'Self-study',
    'Revision',
    'Question Practice',
    'Mock Test',
    'Other',
  ],
  heatmap_thresholds: { low_max: 4, moderate_max: 8, high_max: 12, very_high_max: 14 },
  date_format: 'DD MMM YYYY',
  time_format: '12h',
  week_start_day: 'Monday',
  theme: 'light',
  timer_sound_enabled: true,
  timer_hourly_reminder: true,
};

const NAV_ITEMS: Array<{ id: ModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'timer', label: 'Study Timer', icon: Clock },
  { id: 'history', label: 'Study History', icon: History },
  { id: 'subjects', label: 'CA Final Subjects', icon: GraduationCap },
  { id: 'tasks', label: 'Daily Completion', icon: CheckSquare },
  { id: 'journal', label: 'Learning Journal', icon: BookOpen },
  { id: 'calendar', label: 'Study Calendar', icon: Calendar },
  { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { id: 'export', label: 'Excel Export & Data', icon: FileSpreadsheet },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_CLIENT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [sidebarNow, setSidebarNow] = useState(() => Date.now());

  const notify = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const loadCoreState = useCallback(async () => {
    try {
      const [dash, setRes] = await Promise.all([
        api.getDashboard(getTodayLocalDate()),
        api.getSettings(),
      ]);
      setDashboard(dash);
      setSettings(setRes.settings);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to reach local database server.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadCoreState();
  }, [loadCoreState]);

  // Synchronize light / dark mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Keep sidebar live timer readout ticking while browsing any module
  useEffect(() => {
    if (!dashboard?.active_timer) return;
    const id = window.setInterval(() => setSidebarNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [dashboard?.active_timer]);

  const toggleTheme = async () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    setSettings((prev) => ({ ...prev, theme: nextTheme }));
    try {
      const res = await api.updateSettings({ theme: nextTheme });
      setSettings(res.settings);
    } catch {
      // keep optimistic UI
    }
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeModule) || NAV_ITEMS[0];
  const activeTimer = dashboard?.active_timer || null;
  const activeElapsed = activeTimer ? computeElapsedSeconds(activeTimer, sidebarNow).elapsedSec : 0;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Permanent Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-16 items-center border-b border-slate-200 px-5 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveModule('dashboard')}
            className="text-left focus:outline-none"
          >
            <div className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50">
              CA Final Study Tracker
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Personal Productivity Ledger
            </div>
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4" aria-label="Primary modules">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Live Timer Banner in Sidebar (only shown when real timer is active) */}
        {activeTimer && (
          <div className="mx-3 mb-3 rounded-lg border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/70 dark:bg-blue-950/50">
            <div className="flex items-center justify-between text-[11px] font-semibold text-blue-800 dark:text-blue-300">
              <span>{activeTimer.status === 'running' ? 'Timer Running' : 'Timer Paused'}</span>
              <span>{activeTimer.subject_code}</span>
            </div>
            <div className="mt-1 font-mono-tabular text-lg font-bold text-slate-900 dark:text-slate-50">
              {formatHMS(activeElapsed)}
            </div>
            <button
              type="button"
              onClick={() => setActiveModule('timer')}
              className="mt-1.5 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              Open Timer Controls
            </button>
          </div>
        )}

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span>{settings.theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
            {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="fixed inset-0 bg-slate-950/50" />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl dark:bg-slate-900">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-50">
                CA Final Study Tracker
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-3 dark:border-slate-800">
              <button
                type="button"
                onClick={toggleTheme}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <span>Switch to {settings.theme === 'dark' ? 'Light' : 'Dark'} Mode</span>
                {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs lg:h-16 lg:px-8 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              {activeNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeModule !== 'export' && (
              <button
                type="button"
                onClick={() => setActiveModule('export')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export Excel
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 lg:px-8">
          {activeModule === 'dashboard' && (
            <DashboardView
              data={dashboard}
              loading={loading}
              settings={settings}
              onRefresh={loadCoreState}
              onNavigate={setActiveModule}
              onNotify={notify}
            />
          )}

          {activeModule === 'timer' && (
            <StudyTimerView
              activeTimer={activeTimer}
              subjects={dashboard?.subjects || []}
              settings={settings}
              onGlobalRefresh={loadCoreState}
              onNotify={notify}
            />
          )}

          {activeModule === 'history' && (
            <StudyHistoryView
              subjects={dashboard?.subjects || []}
              settings={settings}
              onNotify={notify}
            />
          )}

          {activeModule === 'subjects' && (
            <SubjectTrackerView
              subjects={dashboard?.subjects || []}
              settings={settings}
              onRefresh={loadCoreState}
              onNotify={notify}
            />
          )}

          {activeModule === 'tasks' && (
            <DailyTasksView
              subjects={dashboard?.subjects || []}
              settings={settings}
              onGlobalRefresh={loadCoreState}
              onNotify={notify}
            />
          )}

          {activeModule === 'journal' && (
            <LearningJournalView
              subjects={dashboard?.subjects || []}
              settings={settings}
              onNotify={notify}
            />
          )}

          {activeModule === 'calendar' && (
            <StudyCalendarView settings={settings} onNotify={notify} />
          )}

          {activeModule === 'analytics' && (
            <AnalyticsView
              subjects={dashboard?.subjects || []}
              settings={settings}
              onNotify={notify}
            />
          )}

          {activeModule === 'export' && (
            <ExportDataView
              subjects={dashboard?.subjects || []}
              settings={settings}
              onRestored={loadCoreState}
              onNotify={notify}
            />
          )}

          {activeModule === 'settings' && (
            <SettingsView
              settings={settings}
              subjects={dashboard?.subjects || []}
              onSettingsUpdated={(next) => {
                setSettings(next);
                loadCoreState();
              }}
              onSubjectsUpdated={loadCoreState}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-lg border px-4 py-2.5 text-xs font-medium shadow-md ${
                t.tone === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200'
                  : t.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
                  : 'border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
