import React, { useState } from 'react';
import { AlertTriangle, SlidersHorizontal } from 'lucide-react';
import type { AppSettings, PrepStatus, SubjectWithProgress } from '../shared/types';
import { api } from '../lib/api';
import { formatDateDisplay } from '../lib/format';
import { Modal } from '../components/ui/Modal';

interface SubjectTrackerViewProps {
  subjects: SubjectWithProgress[];
  settings: AppSettings;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const PREP_STATUSES: PrepStatus[] = ['Not Started', 'In Progress', 'Revision Phase', 'Completed'];

export function SubjectTrackerView({
  subjects,
  settings,
  onRefresh,
  onNotify,
}: SubjectTrackerViewProps) {
  const [editing, setEditing] = useState<SubjectWithProgress | null>(null);
  const [plannedLec, setPlannedLec] = useState('0');
  const [manualCompLec, setManualCompLec] = useState('0');
  const [plannedSelf, setPlannedSelf] = useState('0');
  const [plannedRev, setPlannedRev] = useState('0');
  const [targetDate, setTargetDate] = useState('');
  const [totalChap, setTotalChap] = useState('0');
  const [compChap, setCompChap] = useState('0');
  const [prepStatus, setPrepStatus] = useState<PrepStatus>('Not Started');
  const [saving, setSaving] = useState(false);

  const openConfig = (sub: SubjectWithProgress) => {
    setEditing(sub);
    setPlannedLec(String(sub.planned_lecture_hours));
    setManualCompLec(String(sub.completed_lecture_hours_manual));
    setPlannedSelf(String(sub.planned_self_study_hours));
    setPlannedRev(String(sub.planned_revision_hours));
    setTargetDate(sub.target_completion_date || '');
    setTotalChap(String(sub.total_chapters));
    setCompChap(String(sub.completed_chapters));
    setPrepStatus(sub.prep_status);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await api.updateSubject(editing.id, {
        planned_lecture_hours: Math.max(0, Number(plannedLec) || 0),
        completed_lecture_hours_manual: Math.max(0, Number(manualCompLec) || 0),
        planned_self_study_hours: Math.max(0, Number(plannedSelf) || 0),
        planned_revision_hours: Math.max(0, Number(plannedRev) || 0),
        target_completion_date: targetDate || null,
        total_chapters: Math.max(0, Math.round(Number(totalChap) || 0)),
        completed_chapters: Math.max(0, Math.round(Number(compChap) || 0)),
        prep_status: prepStatus,
      });
      onNotify(`Updated preparation plan for ${editing.code}.`, 'success');
      setEditing(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update subject.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const totalActualAll = subjects.reduce((a, s) => a + s.total_actual_hours, 0);
  const totalLectureAll = subjects.reduce((a, s) => a + s.completed_lecture_hours_total, 0);
  const totalSelfAll = subjects.reduce((a, s) => a + s.logged_self_study_hours, 0);
  const totalRevAll = subjects.reduce((a, s) => a + s.logged_revision_hours, 0);
  const totalPlannedAll = subjects.reduce((a, s) => a + s.planned_total_hours, 0);
  const underAttended = subjects.filter((s) => s.needs_attention);

  return (
    <div className="space-y-6">
      {/* Summary Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            CA Final Six-Subject Preparation Overview
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Lecture hours are strictly separated from active self-study, question practice, and revision hours
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Logged Study</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {totalActualAll.toFixed(1)}h
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              of {totalPlannedAll.toFixed(0)}h planned
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Lecture Hours Done</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-blue-700 dark:text-blue-400">
              {totalLectureAll.toFixed(1)}h
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Manual baseline + logged</div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Self-Study &amp; Practice</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
              {totalSelfAll.toFixed(1)}h
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Active independent study</div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Revision Hours</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-amber-700 dark:text-amber-400">
              {totalRevAll.toFixed(1)}h
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Dedicated revision blocks</div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Attention Alert</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {underAttended.length}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {underAttended.length > 0
                ? underAttended.map((s) => s.code).join(', ')
                : 'Balanced allocation'}
            </div>
          </div>
        </div>

        {underAttended.length > 0 && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <strong>Insufficient Attention Detected:</strong>{' '}
              {underAttended.map((s) => `${s.code} (${s.share_of_total_pct.toFixed(1)}% share)`).join(', ')}{' '}
              currently receive significantly less than average study time across your six papers.
            </div>
          </div>
        )}
      </section>

      {/* Six Subject Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {subjects.map((sub) => (
          <article
            key={sub.id}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: sub.color }}
                  />
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{sub.code}</span>
                  <span aria-hidden="true">·</span>
                  <span>{sub.prep_status}</span>
                  {sub.needs_attention && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-amber-700 dark:text-amber-400">Low Attention</span>
                    </>
                  )}
                </div>
                <h3 className="mt-1 truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                  {sub.name}
                </h3>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Target Date: {formatDateDisplay(sub.target_completion_date, settings.date_format)} · Share:{' '}
                  <span className="font-mono-tabular font-medium text-slate-700 dark:text-slate-300">
                    {sub.share_of_total_pct.toFixed(1)}%
                  </span>{' '}
                  · Today: <span className="font-mono-tabular">{sub.today_hours.toFixed(1)}h</span> · 7d:{' '}
                  <span className="font-mono-tabular">{sub.week_hours.toFixed(1)}h</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openConfig(sub)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Configure
              </button>
            </div>

            {/* Distinct Progress Bars: Lectures vs Chapters vs Overall Planned */}
            <div className="mt-4 space-y-3">
              <div>
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Recorded Lectures</span>
                  <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                    {sub.completed_lecture_hours_total.toFixed(1)}h / {sub.planned_lecture_hours.toFixed(1)}h (
                    {sub.lecture_completion_pct.toFixed(0)}%) · Rem: {sub.remaining_lecture_hours.toFixed(1)}h
                  </span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${sub.lecture_completion_pct}%`, backgroundColor: sub.color }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Chapter Completion</span>
                  <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                    {sub.completed_chapters} / {sub.total_chapters} chapters ({sub.chapter_completion_pct.toFixed(0)}%)
                  </span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-600"
                    style={{ width: `${sub.chapter_completion_pct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Planned vs Actual Study Hours</span>
                  <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                    {sub.total_actual_hours.toFixed(1)}h logged / {sub.planned_total_hours.toFixed(1)}h total plan (
                    {sub.overall_completion_pct.toFixed(0)}%)
                  </span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-slate-800 dark:bg-slate-300"
                    style={{ width: `${sub.overall_completion_pct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Granular Breakdown Strip */}
            <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-3.5 text-xs dark:border-slate-800">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Lectures Logged</div>
                <div className="mt-0.5 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                  {sub.logged_lecture_hours.toFixed(2)}h
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Self-Study / Practice</div>
                <div className="mt-0.5 font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                  {sub.logged_self_study_hours.toFixed(2)}h
                  {sub.planned_self_study_hours > 0 ? ` / ${sub.planned_self_study_hours}h` : ''}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Revision Hours</div>
                <div className="mt-0.5 font-mono-tabular font-semibold text-amber-700 dark:text-amber-400">
                  {sub.logged_revision_hours.toFixed(2)}h
                  {sub.planned_revision_hours > 0 ? ` / ${sub.planned_revision_hours}h` : ''}
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* Subject Plan Configuration Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Configure ${editing.code} — ${editing.name}` : 'Configure Subject'}
        subtitle="Set lecture targets, self-study/revision plans, chapter milestones, and preparation status."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Total Planned Lecture Hours
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={plannedLec}
                onChange={(e) => setPlannedLec(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Prior Completed Lecture Hours (Before Tracker)
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={manualCompLec}
                onChange={(e) => setManualCompLec(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {editing && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  +{editing.logged_lecture_hours.toFixed(2)}h automatically added from Recorded Lecture sessions
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Planned Self-Study Hours
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={plannedSelf}
                onChange={(e) => setPlannedSelf(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Planned Revision Hours
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={plannedRev}
                onChange={(e) => setPlannedRev(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Total Chapters in Syllabus
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={totalChap}
                onChange={(e) => setTotalChap(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Chapters Completed
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={compChap}
                onChange={(e) => setCompChap(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Target Completion Date
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Current Preparation Status
              </label>
              <select
                value={prepStatus}
                onChange={(e) => setPrepStatus(e.target.value as PrepStatus)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {PREP_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              {saving ? 'Saving...' : 'Save Subject Plan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
