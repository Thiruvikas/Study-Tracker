import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { ActiveTimerState, AppSettings, StudySession, SubjectWithProgress } from '../shared/types';
import { api } from '../lib/api';
import { formatDateDisplay, formatHMS, formatTimeDisplay } from '../lib/format';
import { TimerWidget } from '../components/TimerWidget';
import { SessionEditorModal } from '../components/SessionEditorModal';
import { ConfirmDialog } from '../components/ui/Modal';

interface StudyTimerViewProps {
  activeTimer: ActiveTimerState | null;
  subjects: SubjectWithProgress[];
  settings: AppSettings;
  onGlobalRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function StudyTimerView({
  activeTimer,
  subjects,
  settings,
  onGlobalRefresh,
  onNotify,
}: StudyTimerViewProps) {
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterSubject, setFilterSubject] = useState('');
  const [filterActivity, setFilterActivity] = useState('');
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudySession | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSessions({
        subjectId: filterSubject ? Number(filterSubject) : undefined,
        activityType: filterActivity || undefined,
        search: search || undefined,
      });
      setSessions(res.sessions);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load sessions.', 'error');
    } finally {
      setLoading(false);
    }
  }, [filterSubject, filterActivity, search, onNotify]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleChanged = () => {
    loadSessions();
    onGlobalRefresh();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteSession(deleteTarget.id);
      setDeleteTarget(null);
      onNotify('Session deleted and daily totals updated.', 'info');
      handleChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete session.', 'error');
    }
  };

  const totalActualSec = sessions.reduce((acc, s) => acc + s.actual_seconds, 0);
  const totalPausedSec = sessions.reduce((acc, s) => acc + s.paused_seconds, 0);

  return (
    <div className="space-y-6">
      <TimerWidget
        activeTimer={activeTimer}
        subjects={subjects}
        settings={settings}
        onTimerChanged={handleChanged}
        onNotify={onNotify}
      />

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Study Session Logs
            </h2>
            <p className="mt-0.5 font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
              {sessions.length} session{sessions.length === 1 ? '' : 's'} · Net Study: {(totalActualSec / 3600).toFixed(2)}h · Paused Excluded: {formatHMS(totalPausedSec)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingSession(null);
              setEditorOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Manual Session
          </button>
        </div>

        {/* Filters */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chapter, subject, remarks..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">All CA Final Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>

          <select
            value={filterActivity}
            onChange={(e) => setFilterActivity(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">All Activity Types</option>
            {settings.activity_categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="mt-4 space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              No study sessions match the current filters.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Start a live study timer above or log a manual session to populate your permanent study log.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-3">Subject</th>
                  <th className="py-2.5 pr-3">Chapter / Topic</th>
                  <th className="py-2.5 pr-3">Activity</th>
                  <th className="py-2.5 pr-3">Start – End</th>
                  <th className="py-2.5 pr-3 text-right">Paused</th>
                  <th className="py-2.5 pr-3 text-right">Actual Time</th>
                  <th className="py-2.5 pr-3">Remarks</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-3 font-mono-tabular text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatDateDisplay(s.study_date, settings.date_format)}
                    </td>
                    <td className="py-3 pr-3 text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {s.subject_code}
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-700 dark:text-slate-300">
                      {s.chapter || '—'}
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {s.activity_type}
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatTimeDisplay(s.start_time, settings.time_format)} –{' '}
                      {formatTimeDisplay(s.end_time, settings.time_format)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-tabular text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatHMS(s.paused_seconds)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatHMS(s.actual_seconds)}
                    </td>
                    <td className="max-w-xs truncate py-3 pr-3 text-xs text-slate-500 dark:text-slate-400">
                      {s.remarks || '—'}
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

      <SessionEditorModal
        open={editorOpen}
        session={editingSession}
        subjects={subjects}
        settings={settings}
        onClose={() => setEditorOpen(false)}
        onSaved={handleChanged}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Study Session?"
        message="This removes the study session permanently and updates that calendar date's summary and streak calculations."
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
