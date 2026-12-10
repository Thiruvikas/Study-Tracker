import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Square, Trash2 } from 'lucide-react';
import type { ActiveTimerState, AppSettings, SubjectWithProgress } from '../shared/types';
import { api } from '../lib/api';
import { formatHMS, formatTimeDisplay, playTimerChime } from '../lib/format';
import { ConfirmDialog } from './ui/Modal';

interface TimerWidgetProps {
  activeTimer: ActiveTimerState | null;
  subjects: SubjectWithProgress[];
  settings: AppSettings;
  onTimerChanged: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  compact?: boolean;
}

export function computeElapsedSeconds(timer: ActiveTimerState, nowMs: number): {
  elapsedSec: number;
  pausedSec: number;
} {
  const startMs = new Date(timer.started_at).getTime();
  const basePaused = timer.accumulated_paused_seconds || 0;
  if (timer.status === 'paused' && timer.paused_at) {
    const pausedAtMs = new Date(timer.paused_at).getTime();
    const extraPaused = Math.max(0, Math.floor((nowMs - pausedAtMs) / 1000));
    const totalElapsedBeforePause = Math.max(0, Math.floor((pausedAtMs - startMs) / 1000));
    return {
      elapsedSec: Math.max(0, totalElapsedBeforePause - basePaused),
      pausedSec: basePaused + extraPaused,
    };
  }
  const totalWallSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  return {
    elapsedSec: Math.max(0, totalWallSec - basePaused),
    pausedSec: basePaused,
  };
}

export function TimerWidget({
  activeTimer,
  subjects,
  settings,
  onTimerChanged,
  onNotify,
  compact = false,
}: TimerWidgetProps) {
  const [subjectId, setSubjectId] = useState<number>(subjects[0]?.id || 1);
  const [chapter, setChapter] = useState('');
  const [activityType, setActivityType] = useState(settings.activity_categories[0] || 'Self-study');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const lastHourMilestoneRef = useRef<number>(0);

  // Sync form controls when activeTimer loads or recovers after page refresh
  useEffect(() => {
    if (activeTimer) {
      setSubjectId(activeTimer.subject_id);
      setChapter(activeTimer.chapter || '');
      setActivityType(activeTimer.activity_type || 'Self-study');
      setRemarks(activeTimer.remarks || '');
    } else if (subjects.length > 0 && !subjects.some((s) => s.id === subjectId)) {
      setSubjectId(subjects[0].id);
    }
  }, [activeTimer, subjects]);

  // Timestamp-driven 1-second tick (no counter drift)
  useEffect(() => {
    if (!activeTimer) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (settings.timer_hourly_reminder && settings.timer_sound_enabled && activeTimer.status === 'running') {
        const { elapsedSec } = computeElapsedSeconds(activeTimer, current);
        const completedHours = Math.floor(elapsedSec / 3600);
        if (completedHours > 0 && completedHours > lastHourMilestoneRef.current) {
          lastHourMilestoneRef.current = completedHours;
          playTimerChime('milestone');
        }
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [activeTimer, settings.timer_hourly_reminder, settings.timer_sound_enabled]);

  const selectedSubject = subjects.find((s) => s.id === subjectId);
  const timing = activeTimer ? computeElapsedSeconds(activeTimer, nowMs) : { elapsedSec: 0, pausedSec: 0 };

  const handleStart = async () => {
    if (!subjectId) {
      onNotify('Please select a subject before starting the timer.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.startTimer({
        subject_id: subjectId,
        chapter,
        activity_type: activityType,
        remarks,
      });
      lastHourMilestoneRef.current = 0;
      if (settings.timer_sound_enabled) playTimerChime('start');
      onNotify('Study session timer started.', 'success');
      onTimerChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to start timer.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePause = async () => {
    setBusy(true);
    try {
      await api.pauseTimer();
      onNotify('Study session paused. Paused time is excluded from study duration.', 'info');
      onTimerChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to pause timer.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleResume = async () => {
    setBusy(true);
    try {
      await api.resumeTimer();
      onNotify('Study session resumed.', 'success');
      onTimerChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to resume timer.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    setBusy(true);
    try {
      const res = await api.stopTimer({ chapter, remarks });
      if (settings.timer_sound_enabled) playTimerChime('stop');
      setChapter('');
      setRemarks('');
      onNotify(
        res.split_across_midnight
          ? 'Session crossed midnight and was automatically split across both calendar dates.'
          : 'Study session saved to your local database.',
        'success'
      );
      onTimerChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save session.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = async () => {
    setConfirmDiscard(false);
    setBusy(true);
    try {
      await api.discardTimer();
      onNotify('Active timer discarded without saving.', 'info');
      onTimerChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to discard timer.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBlurMetaSave = async () => {
    if (!activeTimer) return;
    try {
      await api.updateTimerMeta({
        subject_id: subjectId,
        chapter,
        activity_type: activityType,
        remarks,
      });
    } catch {
      // silent background sync
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Digital Study Timer
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Timestamp-based tracking · Automatically survives refresh, restart, and midnight crossover
          </p>
        </div>
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
          {activeTimer ? (
            activeTimer.status === 'running' ? (
              <span className="text-emerald-700 dark:text-emerald-400">
                Recording · Started {formatTimeDisplay(activeTimer.started_at, settings.time_format)}
              </span>
            ) : (
              <span className="text-amber-700 dark:text-amber-400">
                Paused · Started {formatTimeDisplay(activeTimer.started_at, settings.time_format)}
              </span>
            )
          ) : (
            <span>Ready to start</span>
          )}
        </div>
      </div>

      {/* Session configuration fields */}
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            CA Final Subject
          </label>
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(Number(e.target.value))}
            onBlur={handleBlurMetaSave}
            disabled={busy}
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            Chapter / Topic
          </label>
          <input
            type="text"
            list="subject-chapters-datalist"
            value={chapter}
            onChange={(e) => setChapter(e.target.value)}
            onBlur={handleBlurMetaSave}
            placeholder="e.g. Ind AS 115, Derivatives, SA 700"
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <datalist id="subject-chapters-datalist">
            {(selectedSubject?.chapters || []).map((ch) => (
              <option key={ch} value={ch} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            Activity Type
          </label>
          <select
            value={activityType}
            onChange={(e) => setActivityType(e.target.value)}
            onBlur={handleBlurMetaSave}
            disabled={busy}
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {settings.activity_categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            Session Remarks (Optional)
          </label>
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            onBlur={handleBlurMetaSave}
            placeholder="Focus note, lecture #, question set"
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Prominent Digital Clock Display & Controls */}
      <div
        className={`mt-6 flex flex-col items-center justify-between gap-6 rounded-xl border border-slate-200 bg-slate-50 px-6 ${
          compact ? 'py-6 lg:flex-row' : 'py-8 lg:flex-row'
        } dark:border-slate-800 dark:bg-slate-950/60`}
      >
        <div className="text-center lg:text-left">
          <div
            className={`font-mono-tabular font-semibold tracking-tight text-slate-900 dark:text-slate-50 ${
              compact ? 'text-5xl sm:text-6xl' : 'text-6xl sm:text-7xl'
            }`}
          >
            {formatHMS(timing.elapsedSec)}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 lg:justify-start">
            <span>
              Start:{' '}
              <strong className="font-mono-tabular font-medium text-slate-700 dark:text-slate-200">
                {activeTimer ? formatTimeDisplay(activeTimer.started_at, settings.time_format) : '—'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Paused Excluded:{' '}
              <strong className="font-mono-tabular font-medium text-slate-700 dark:text-slate-200">
                {formatHMS(timing.pausedSec)}
              </strong>
            </span>
            {activeTimer && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Subject:{' '}
                  <strong className="font-medium text-slate-700 dark:text-slate-200">
                    {activeTimer.subject_code} ({activeTimer.activity_type})
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          {!activeTimer ? (
            <button
              type="button"
              onClick={handleStart}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4 fill-current" />
              Start Session
            </button>
          ) : (
            <>
              {activeTimer.status === 'running' ? (
                <button
                  type="button"
                  onClick={handlePause}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60 whitespace-nowrap shrink-0"
                >
                  <Pause className="h-4 w-4" />
                  Pause
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleResume}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-4 w-4" />
                  Resume
                </button>
              )}

              <button
                type="button"
                onClick={handleStop}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop &amp; Save
              </button>

              <button
                type="button"
                onClick={() => setConfirmDiscard(true)}
                disabled={busy}
                title="Discard active session without saving"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-3 text-sm font-medium text-slate-600 transition-colors hover:border-red-200 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-red-900 dark:hover:text-red-400 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-4 w-4" />
                Discard
              </button>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard Active Study Session?"
        message="This will clear the running timer without saving any study hours to your history. This cannot be undone."
        confirmLabel="Discard Timer"
        destructive
        onConfirm={handleDiscard}
        onCancel={() => setConfirmDiscard(false)}
      />
    </section>
  );
}
