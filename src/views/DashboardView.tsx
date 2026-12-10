import React, { useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import type {
  AppSettings,
  DashboardPayload,
  DailyTask,
  ModuleId,
  StudySession,
} from '../shared/types';
import { api } from '../lib/api';
import { formatDateDisplay, formatHMS, formatTimeDisplay } from '../lib/format';
import { TimerWidget } from '../components/TimerWidget';
import { SessionEditorModal } from '../components/SessionEditorModal';
import { ConfirmDialog } from '../components/ui/Modal';

interface DashboardViewProps {
  data: DashboardPayload | null;
  loading: boolean;
  settings: AppSettings;
  onRefresh: () => void;
  onNavigate: (mod: ModuleId) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function DashboardView({
  data,
  loading,
  settings,
  onRefresh,
  onNavigate,
  onNotify,
}: DashboardViewProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudySession | null>(null);

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 xl:grid-cols-7">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      </div>
    );
  }

  const handleToggleTask = async (task: DailyTask) => {
    const nextStatus = task.status === 'Completed' ? 'Not Started' : 'Completed';
    try {
      await api.updateTask(task.id, {
        status: nextStatus,
        completed_date: nextStatus === 'Completed' ? data.today_date : null,
      });
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update task.', 'error');
    }
  };

  const handleDeleteSession = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteSession(deleteTarget.id);
      setDeleteTarget(null);
      onNotify('Study session deleted and daily totals updated.', 'info');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete session.', 'error');
    }
  };

  const progressWidth = Math.min(100, data.achievement_pct);
  const completedTasksToday = data.today_tasks.filter((t) => t.status === 'Completed').length;
  const taskCompletionPct =
    data.today_tasks.length > 0 ? Math.round((completedTasksToday / data.today_tasks.length) * 100) : 0;

  const kpis = [
    {
      label: "Today's Study",
      value: `${data.today_hours.toFixed(2)}h`,
      sub: formatDateDisplay(data.today_date, settings.date_format),
      accent: 'text-slate-900 dark:text-slate-50',
    },
    {
      label: 'Daily Target',
      value: `${data.daily_target_hours.toFixed(1)}h`,
      sub: 'Configurable in Settings',
      accent: 'text-slate-900 dark:text-slate-50',
    },
    {
      label: 'Remaining Today',
      value: `${data.remaining_hours.toFixed(2)}h`,
      sub: data.remaining_hours === 0 ? 'Daily goal met' : 'Left to hit target',
      accent: data.remaining_hours === 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-50',
    },
    {
      label: 'Target Achieved',
      value: `${data.achievement_pct.toFixed(1)}%`,
      sub: data.achievement_pct >= 100 ? 'On target' : 'In progress',
      accent:
        data.achievement_pct >= 100
          ? 'text-emerald-700 dark:text-emerald-400'
          : data.achievement_pct >= 60
          ? 'text-amber-700 dark:text-amber-400'
          : 'text-slate-900 dark:text-slate-50',
    },
    {
      label: 'Sessions Today',
      value: String(data.completed_sessions_today),
      sub: 'Completed blocks',
      accent: 'text-slate-900 dark:text-slate-50',
    },
    {
      label: 'Study Streak',
      value: `${data.current_streak}d`,
      sub: `Longest: ${data.longest_streak} days`,
      accent: data.current_streak > 0 ? 'text-blue-700 dark:text-blue-400' : 'text-slate-900 dark:text-slate-50',
    },
    {
      label: 'This Month',
      value: `${data.month_total_hours.toFixed(1)}h`,
      sub: 'Cumulative logged',
      accent: 'text-slate-900 dark:text-slate-50',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Prominent Digital Study Timer */}
      <TimerWidget
        activeTimer={data.active_timer}
        subjects={data.subjects}
        settings={settings}
        onTimerChanged={onRefresh}
        onNotify={onNotify}
        compact
      />

      {/* 2. Today's Study Overview KPI Strip + Target Progress Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Today&apos;s Study Overview
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dynamic totals calculated from recorded SQLite study sessions
            </p>
          </div>
          <div className="font-mono-tabular text-xs font-medium text-slate-600 dark:text-slate-300">
            {data.today_hours.toFixed(2)}h / {data.daily_target_hours.toFixed(1)}h ({data.achievement_pct.toFixed(1)}%)
          </div>
        </div>

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              data.achievement_pct >= 100
                ? 'bg-emerald-600'
                : data.achievement_pct >= 50
                ? 'bg-blue-700 dark:bg-blue-500'
                : 'bg-slate-700 dark:bg-slate-400'
            }`}
            style={{ width: `${progressWidth}%` }}
          />
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 dark:border-slate-800">
          {kpis.map((k) => (
            <div key={k.label} className="min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{k.label}</div>
              <div className={`mt-1 font-mono-tabular text-2xl font-semibold ${k.accent}`}>{k.value}</div>
              <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{k.sub}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Main Two-Column Grid: Today's Sessions + Subject Allocation & Daily Tasks */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Today's Completed Sessions */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Today&apos;s Completed Sessions
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {data.today_sessions.length} recorded session{data.today_sessions.length === 1 ? '' : 's'} · Edit or remove any entry below
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingSession(null);
                setEditorOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Manual Session
            </button>
          </div>

          {data.today_sessions.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No study sessions recorded today yet.
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Start the digital timer above or log an earlier offline study block to begin tracking today&apos;s target.
              </p>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2.5 pr-3">Subject &amp; Chapter</th>
                    <th className="py-2.5 pr-3">Activity</th>
                    <th className="py-2.5 pr-3">Window</th>
                    <th className="py-2.5 pr-3 text-right">Net Time</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {data.today_sessions.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {s.subject_code}
                          {s.chapter ? ` · ${s.chapter}` : ''}
                        </div>
                        {s.remarks && (
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{s.remarks}</div>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {s.activity_type}
                      </td>
                      <td className="py-3 pr-3 font-mono-tabular text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatTimeDisplay(s.start_time, settings.time_format)} –{' '}
                        {formatTimeDisplay(s.end_time, settings.time_format)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatHMS(s.actual_seconds)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSession(s);
                              setEditorOpen(true);
                            }}
                            aria-label="Edit session"
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            aria-label="Delete session"
                            className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right: Subject-wise Study Allocation & Today's Task Checklist */}
        <div className="space-y-6 xl:col-span-5">
          {/* Subject Allocation */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  CA Final Subject Allocation
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cumulative hours &amp; share across all 6 papers
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('subjects')}
                className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
              >
                Open Tracker
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              {data.subjects.map((sub) => (
                <div key={sub.id}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <div className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-200">
                      <span>{sub.code}</span>
                      <span className="text-slate-400"> · </span>
                      <span className="font-normal text-slate-500 dark:text-slate-400">{sub.name}</span>
                    </div>
                    <div className="font-mono-tabular shrink-0 text-slate-700 dark:text-slate-300">
                      {sub.total_actual_hours.toFixed(1)}h · {sub.share_of_total_pct.toFixed(0)}%
                    </div>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(sub.share_of_total_pct, sub.total_actual_hours > 0 ? 3 : 0))}%`,
                        backgroundColor: sub.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Today's Task Checklist */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Today&apos;s Task Completion
                </h2>
                <p className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                  {completedTasksToday} / {data.today_tasks.length} completed ({taskCompletionPct}%)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
              >
                Manage Tasks
              </button>
            </div>

            {data.today_tasks.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No tasks scheduled for today.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="mt-2 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                >
                  Add daily study tasks
                </button>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.today_tasks.slice(0, 6).map((t) => {
                  const done = t.status === 'Completed';
                  return (
                    <li key={t.id} className="flex items-start gap-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleToggleTask(t)}
                        aria-label={done ? 'Mark incomplete' : 'Mark completed'}
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                          done
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300 bg-white hover:border-blue-600 dark:border-slate-600 dark:bg-slate-950'
                        }`}
                      >
                        {done && <Check className="h-3 w-3 stroke-[3]" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-sm ${
                            done
                              ? 'text-slate-400 line-through dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {t.description}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {t.subject_code} · {t.category}
                          {t.chapter ? ` · ${t.chapter}` : ''}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      <SessionEditorModal
        open={editorOpen}
        session={editingSession}
        subjects={data.subjects}
        settings={settings}
        onClose={() => setEditorOpen(false)}
        onSaved={onRefresh}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Study Session?"
        message={
          deleteTarget
            ? `Delete the ${deleteTarget.subject_code} session (${formatHMS(deleteTarget.actual_seconds)}) on ${formatDateDisplay(deleteTarget.study_date, settings.date_format)}? Daily totals and analytics will recalculate immediately.`
            : ''
        }
        confirmLabel="Delete Session"
        destructive
        onConfirm={handleDeleteSession}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
