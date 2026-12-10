import React, { useEffect, useState } from 'react';
import type { AppSettings, StudySession, SubjectWithProgress } from '../shared/types';
import { api } from '../lib/api';
import { formatHMS, toLocalDateTimeInputValue } from '../lib/format';
import { Modal } from './ui/Modal';

interface SessionEditorModalProps {
  open: boolean;
  session: StudySession | null; // null = create new manual session
  subjects: SubjectWithProgress[];
  settings: AppSettings;
  onClose: () => void;
  onSaved: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SessionEditorModal({
  open,
  session,
  subjects,
  settings,
  onClose,
  onSaved,
  onNotify,
}: SessionEditorModalProps) {
  const [subjectId, setSubjectId] = useState<number>(subjects[0]?.id || 1);
  const [chapter, setChapter] = useState('');
  const [activityType, setActivityType] = useState(settings.activity_categories[0] || 'Self-study');
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [pausedMins, setPausedMins] = useState('0');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (session) {
      setSubjectId(session.subject_id);
      setChapter(session.chapter || '');
      setActivityType(session.activity_type || 'Self-study');
      setStartLocal(toLocalDateTimeInputValue(session.start_time));
      setEndLocal(toLocalDateTimeInputValue(session.end_time));
      setPausedMins(String(Math.round((session.paused_seconds || 0) / 60)));
      setRemarks(session.remarks || '');
    } else {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 3600_000);
      setSubjectId(subjects[0]?.id || 1);
      setChapter('');
      setActivityType(settings.activity_categories[0] || 'Self-study');
      setStartLocal(toLocalDateTimeInputValue(oneHourAgo.toISOString()));
      setEndLocal(toLocalDateTimeInputValue(now.toISOString()));
      setPausedMins('0');
      setRemarks('');
    }
  }, [open, session, subjects, settings]);

  const startMs = startLocal ? new Date(startLocal).getTime() : NaN;
  const endMs = endLocal ? new Date(endLocal).getTime() : NaN;
  const pausedSec = Math.max(0, Math.round((Number(pausedMins) || 0) * 60));
  const netSeconds =
    !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs
      ? Math.max(0, Math.round((endMs - startMs) / 1000) - pausedSec)
      : 0;

  const selectedSubject = subjects.find((s) => s.id === subjectId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      setError('End date/time must be strictly after start date/time.');
      return;
    }
    if (netSeconds <= 0) {
      setError('Actual study duration after excluding pause time must be greater than 0.');
      return;
    }

    setSaving(true);
    try {
      const startIso = new Date(startMs).toISOString();
      const endIso = new Date(endMs).toISOString();
      if (session) {
        const localStart = new Date(startMs);
        const studyDate = `${localStart.getFullYear()}-${String(localStart.getMonth() + 1).padStart(2, '0')}-${String(
          localStart.getDate()
        ).padStart(2, '0')}`;
        await api.updateSession(session.id, {
          study_date: studyDate,
          subject_id: subjectId,
          chapter,
          activity_type: activityType,
          start_time: startIso,
          end_time: endIso,
          paused_seconds: pausedSec,
          remarks,
        });
        onNotify('Study session updated and daily summary recalculated.', 'success');
      } else {
        const res = await api.createSession({
          subject_id: subjectId,
          chapter,
          activity_type: activityType,
          start_time: startIso,
          end_time: endIso,
          paused_seconds: pausedSec,
          remarks,
        });
        onNotify(
          res.split_across_midnight
            ? 'Session logged and split accurately across midnight dates.'
            : 'Study session logged successfully.',
          'success'
        );
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save session.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={session ? `Edit Study Session #${session.id}` : 'Log Manual Study Session'}
      subtitle="Overlapping intervals are automatically checked and cross-midnight sessions split across calendar dates."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Subject</label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(Number(e.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Activity Type</label>
            <select
              value={activityType}
              onChange={(e) => setActivityType(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {settings.activity_categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Chapter / Topic</label>
          <input
            type="text"
            list="modal-chapters-datalist"
            value={chapter}
            onChange={(e) => setChapter(e.target.value)}
            placeholder="e.g. Consolidation, Forex Management, Capital Gains"
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <datalist id="modal-chapters-datalist">
            {(selectedSubject?.chapters || []).map((ch) => (
              <option key={ch} value={ch} />
            ))}
          </datalist>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Start Time</label>
            <input
              type="datetime-local"
              value={startLocal}
              onChange={(e) => setStartLocal(e.target.value)}
              required
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">End Time</label>
            <input
              type="datetime-local"
              value={endLocal}
              onChange={(e) => setEndLocal(e.target.value)}
              required
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Paused Duration (Minutes)
            </label>
            <input
              type="number"
              min={0}
              step={1}
              value={pausedMins}
              onChange={(e) => setPausedMins(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-col justify-end rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-950/60">
            <span className="text-xs text-slate-500 dark:text-slate-400">Calculated Net Study Time</span>
            <span className="font-mono-tabular text-base font-semibold text-slate-900 dark:text-slate-100">
              {formatHMS(netSeconds)} ({(netSeconds / 3600).toFixed(2)}h)
            </span>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Session Remarks</label>
          <textarea
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Optional notes about focus, questions solved, or doubts"
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            {saving ? 'Saving...' : session ? 'Save Changes' : 'Log Session'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
