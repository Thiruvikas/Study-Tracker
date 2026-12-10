import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, FileText, Search } from 'lucide-react';
import type {
  AppSettings,
  DailyRemarksRecord,
  DailySummaryRecord,
  DayDetailPayload,
  SubjectWithProgress,
} from '../shared/types';
import { api } from '../lib/api';
import { formatDateDisplay, formatHMS, formatTimeDisplay, getTodayLocalDate } from '../lib/format';
import { DailyRemarksModal } from '../components/DailyRemarksModal';
import { Modal } from '../components/ui/Modal';

interface StudyHistoryViewProps {
  subjects: SubjectWithProgress[];
  settings: AppSettings;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function StudyHistoryView({ subjects, settings, onNotify }: StudyHistoryViewProps) {
  const [records, setRecords] = useState<DailySummaryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [search, setSearch] = useState('');

  const [remarksModalDate, setRemarksModalDate] = useState<string | null>(null);
  const [remarksInitial, setRemarksInitial] = useState<DailyRemarksRecord | null>(null);
  const [customRemarkDate, setCustomRemarkDate] = useState(getTodayLocalDate());

  const [detailPayload, setDetailPayload] = useState<DayDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getHistory({
        from: fromDate || undefined,
        to: toDate || undefined,
        subjectId: subjectId ? Number(subjectId) : undefined,
        search: search || undefined,
      });
      setRecords(res.history);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load study history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, subjectId, search, onNotify]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const openDayDetail = async (dateStr: string) => {
    setDetailLoading(true);
    try {
      const detail = await api.getDayDetail(dateStr);
      setDetailPayload(detail);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to inspect day.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const openRemarksForDate = async (dateStr: string, existing?: DailyRemarksRecord | null) => {
    if (existing !== undefined) {
      setRemarksInitial(existing);
      setRemarksModalDate(dateStr);
      return;
    }
    try {
      const detail = await api.getDayDetail(dateStr);
      setRemarksInitial(detail.remarks);
      setRemarksModalDate(dateStr);
    } catch {
      setRemarksInitial(null);
      setRemarksModalDate(dateStr);
    }
  };

  const totalHours = records.reduce((acc, r) => acc + r.actual_hours, 0);
  const productiveDays = records.filter((r) => r.is_productive).length;
  const avgHours = records.length > 0 ? totalHours / records.length : 0;

  const statusTextClass = (status: DailySummaryRecord['status']) => {
    switch (status) {
      case 'Target Exceeded':
      case 'Target Achieved':
        return 'text-emerald-700 dark:text-emerald-400';
      case 'Productive':
        return 'text-amber-700 dark:text-amber-400';
      case 'Below Target':
        return 'text-red-700 dark:text-red-400';
      default:
        return 'text-slate-500 dark:text-slate-400';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header summary & Quick Add Daily Remarks */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Day-Wise Study History &amp; Daily Remarks
            </h2>
            <p className="mt-0.5 font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
              {records.length} recorded day{records.length === 1 ? '' : 's'} · Total: {totalHours.toFixed(2)}h · Avg/Day: {avgHours.toFixed(2)}h · Productive Days: {productiveDays}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={customRemarkDate}
              onChange={(e) => setCustomRemarkDate(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            />
            <button
              type="button"
              onClick={() => openRemarksForDate(customRemarkDate)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <FileText className="h-3.5 w-3.5" />
              Add / Edit Daily Remarks
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search date, subject, status, remarks..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From date"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />

          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To date"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />

          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>
        </div>

        {(fromDate || toDate || subjectId || search) && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setSubjectId('');
                setSearch('');
              }}
              className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              Reset Filters
            </button>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="mt-5 space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : records.length === 0 ? (
          <div className="py-12 text-center">
            <CalendarDays className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-700" />
            <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
              No daily study history records found.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Once you record study sessions or save daily remarks, each calendar date appears here with complete metrics.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-3">Date &amp; Day</th>
                  <th className="py-2.5 pr-3 text-right">Actual</th>
                  <th className="py-2.5 pr-3 text-right">Target</th>
                  <th className="py-2.5 pr-3 text-right">Achieved</th>
                  <th className="py-2.5 pr-3 text-right">Remaining</th>
                  <th className="py-2.5 pr-3 text-right">Sessions</th>
                  <th className="py-2.5 pr-3">Subject Breakdown</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Remarks &amp; Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {records.map((r) => {
                  const hasRemarkText =
                    r.remarks &&
                    Boolean(
                      r.remarks.general_observations ||
                        r.remarks.reduced_productivity_reasons ||
                        r.remarks.distractions ||
                        r.remarks.personal_reflections ||
                        r.remarks.areas_for_improvement ||
                        r.remarks.important_events
                    );
                  return (
                    <tr key={r.study_date} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {formatDateDisplay(r.study_date, settings.date_format)}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{r.day_of_week}</div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {r.actual_hours.toFixed(2)}h
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-tabular text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {r.target_hours.toFixed(1)}h
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-tabular text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {r.achievement_pct.toFixed(1)}%
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-tabular text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {r.remaining_hours.toFixed(2)}h
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-tabular text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {r.session_count}
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-600 dark:text-slate-300">
                        {r.subject_distribution.length === 0
                          ? '—'
                          : r.subject_distribution
                              .map((sd) => `${sd.subject_code} ${sd.hours.toFixed(1)}h`)
                              .join(' · ')}
                      </td>
                      <td className={`py-3 pr-3 text-xs font-semibold whitespace-nowrap ${statusTextClass(r.status)}`}>
                        {r.status}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() => openRemarksForDate(r.study_date, r.remarks)}
                            className="font-medium text-blue-700 hover:underline dark:text-blue-400"
                          >
                            {hasRemarkText ? 'Edit Remarks' : 'Add Remarks'}
                          </button>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <button
                            type="button"
                            onClick={() => openDayDetail(r.study_date)}
                            className="font-medium text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
                          >
                            Inspect
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <DailyRemarksModal
        open={Boolean(remarksModalDate)}
        date={remarksModalDate || getTodayLocalDate()}
        initialRemarks={remarksInitial}
        settings={settings}
        onClose={() => setRemarksModalDate(null)}
        onSaved={loadHistory}
        onNotify={onNotify}
      />

      <Modal
        open={Boolean(detailPayload) || detailLoading}
        onClose={() => setDetailPayload(null)}
        title={
          detailPayload
            ? `Study Day Report — ${formatDateDisplay(detailPayload.date, settings.date_format)}`
            : 'Loading Day Report...'
        }
        subtitle={
          detailPayload
            ? `${detailPayload.summary.day_of_week} · ${detailPayload.summary.actual_hours.toFixed(2)}h / ${detailPayload.summary.target_hours.toFixed(1)}h (${detailPayload.summary.achievement_pct.toFixed(1)}%) · ${detailPayload.summary.status}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {detailLoading || !detailPayload ? (
          <div className="h-32 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
        ) : (
          <div className="space-y-5">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Recorded Study Sessions ({detailPayload.sessions.length})
              </h3>
              {detailPayload.sessions.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  No study sessions recorded on this date.
                </p>
              ) : (
                <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {detailPayload.sessions.map((s) => (
                    <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{s.subject_code}</span>
                        {s.chapter && <span className="text-slate-600 dark:text-slate-300"> · {s.chapter}</span>}
                        <span className="text-slate-400"> · </span>
                        <span className="text-slate-500 dark:text-slate-400">{s.activity_type}</span>
                      </div>
                      <div className="font-mono-tabular text-slate-700 dark:text-slate-200">
                        {formatTimeDisplay(s.start_time, settings.time_format)} –{' '}
                        {formatTimeDisplay(s.end_time, settings.time_format)} · <strong>{formatHMS(s.actual_seconds)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {detailPayload.remarks && (
              <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Daily Remarks</h3>
                  <button
                    type="button"
                    onClick={() => {
                      const dt = detailPayload.date;
                      const rm = detailPayload.remarks;
                      setDetailPayload(null);
                      openRemarksForDate(dt, rm);
                    }}
                    className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    Edit Remarks
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  {[
                    ['General Observations', detailPayload.remarks.general_observations],
                    ['Reduced Productivity Reasons', detailPayload.remarks.reduced_productivity_reasons],
                    ['Distractions', detailPayload.remarks.distractions],
                    ['Personal Reflections', detailPayload.remarks.personal_reflections],
                    ['Areas for Improvement', detailPayload.remarks.areas_for_improvement],
                    ['Important Events', detailPayload.remarks.important_events],
                  ]
                    .filter(([, val]) => Boolean(val))
                    .map(([label, val]) => (
                      <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                        <div className="font-semibold text-slate-700 dark:text-slate-300">{label}</div>
                        <p className="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-400">{val}</p>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
