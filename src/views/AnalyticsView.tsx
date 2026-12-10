import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsPayload, AppSettings, SubjectWithProgress } from '../shared/types';
import { api } from '../lib/api';
import { formatDateDisplay, getTodayLocalDate, shiftLocalDate } from '../lib/format';

interface AnalyticsViewProps {
  subjects: SubjectWithProgress[];
  settings: AppSettings;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type AnalyticsTab = 'daily' | 'weekly' | 'monthly' | 'subject';

export function AnalyticsView({ subjects, settings, onNotify }: AnalyticsViewProps) {
  const today = getTodayLocalDate();
  const [tab, setTab] = useState<AnalyticsTab>('daily');
  const [fromDate, setFromDate] = useState(() => shiftLocalDate(today, -29));
  const [toDate, setToDate] = useState(today);
  const [subjectId, setSubjectId] = useState('');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAnalytics({
        from: fromDate,
        to: toDate,
        subjectId: subjectId ? Number(subjectId) : undefined,
      });
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load analytics.', 'error');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, subjectId, onNotify]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const applyPreset = (days: number) => {
    setToDate(today);
    setFromDate(shiftLocalDate(today, -(days - 1)));
  };

  const applyYearToDate = () => {
    setToDate(today);
    setFromDate(`${today.slice(0, 4)}-01-01`);
  };

  const hasSessions =
    data &&
    (data.daily.series.some((d) => d.actual_hours > 0) ||
      data.weekly.current_week_hours > 0 ||
      data.monthly.current_month_hours > 0);

  return (
    <div className="space-y-6">
      {/* Filter & Tab Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                ['daily', 'Daily Analytics'],
                ['weekly', 'Weekly Analytics'],
                ['monthly', 'Monthly Analytics'],
                ['subject', 'Subject-wise Analytics'],
              ] as Array<[AnalyticsTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => applyPreset(7)}
              className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              7D
            </button>
            <button
              type="button"
              onClick={() => applyPreset(30)}
              className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              30D
            </button>
            <button
              type="button"
              onClick={() => applyPreset(90)}
              className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              90D
            </button>
            <button
              type="button"
              onClick={applyYearToDate}
              className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              YTD
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">Subject Filter</label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="">All Six Subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {loading || !data ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      ) : (
        <>
          {!hasSessions && (
            <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              No study sessions recorded inside this date range yet. All charts below are live-bound to your SQLite database and will populate automatically as soon as you record sessions.
            </div>
          )}

          {/* TAB A: DAILY ANALYTICS */}
          {tab === 'daily' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Actual Daily Study Hours vs Target ({data.daily.target_hours}h)
                  </h3>
                  <div className="mt-4 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.daily.series}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="date" tickFormatter={(d) => String(d).slice(5)} fontSize={11} />
                        <YAxis fontSize={11} unit="h" />
                        <Tooltip />
                        <ReferenceLine
                          y={data.daily.target_hours}
                          stroke="#16a34a"
                          strokeDasharray="4 4"
                          label={{ value: `Target ${data.daily.target_hours}h`, position: 'insideTopRight', fontSize: 11 }}
                        />
                        <Bar dataKey="actual_hours" name="Actual Hours" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Subject-wise Distribution
                  </h3>
                  {data.daily.subject_distribution.length === 0 ? (
                    <div className="flex h-72 items-center justify-center text-xs text-slate-400">
                      No subject hours recorded in selected period.
                    </div>
                  ) : (
                    <div className="mt-4 h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={data.daily.subject_distribution}
                            dataKey="hours"
                            nameKey="code"
                            innerRadius={56}
                            outerRadius={88}
                            paddingAngle={2}
                          >
                            {data.daily.subject_distribution.map((entry) => (
                              <Cell key={entry.code} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(val) => `${Number(val).toFixed(2)}h`} />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </section>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Hour-of-Day Study Distribution
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Identifies your peak concentration hours across the 24-hour clock
                  </p>
                  <div className="mt-4 h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.daily.hourly_distribution}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="label" fontSize={10} interval={2} />
                        <YAxis fontSize={11} unit="h" />
                        <Tooltip />
                        <Bar dataKey="hours" name="Hours Started" fill="#0f766e" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Daily Sessions &amp; Task Completion %
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Tracks task execution alongside daily completed session volume
                  </p>
                  <div className="mt-4 h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.daily.series}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="date" tickFormatter={(d) => String(d).slice(5)} fontSize={11} />
                        <YAxis fontSize={11} domain={[0, 100]} unit="%" />
                        <Tooltip />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="task_completion_pct"
                          name="Task Completion %"
                          stroke="#7c3aed"
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* TAB B: WEEKLY ANALYTICS */}
          {tab === 'weekly' && (
            <div className="space-y-6">
              <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Current Week</div>
                    <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
                      {data.weekly.current_week_hours.toFixed(1)}h
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">vs Previous Week</div>
                    <div
                      className={`mt-1 font-mono-tabular text-2xl font-semibold ${
                        (data.weekly.week_delta_pct || 0) >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {data.weekly.week_delta_pct === null
                        ? '—'
                        : `${data.weekly.week_delta_pct >= 0 ? '+' : ''}${data.weekly.week_delta_pct}%`}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Prev: {data.weekly.previous_week_hours.toFixed(1)}h
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Avg Daily Hours</div>
                    <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
                      {data.weekly.avg_daily_hours.toFixed(2)}h
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Weekly Achievement</div>
                    <div className="mt-1 font-mono-tabular text-2xl font-semibold text-blue-700 dark:text-blue-400">
                      {data.weekly.weekly_achievement_pct.toFixed(1)}%
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Target: {data.weekly.weekly_target_hours}h
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Highest Day</div>
                    <div className="mt-1 font-mono-tabular text-xl font-semibold text-emerald-700 dark:text-emerald-400">
                      {data.weekly.highest_day ? `${data.weekly.highest_day.hours}h` : '—'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {data.weekly.highest_day
                        ? formatDateDisplay(data.weekly.highest_day.date, settings.date_format)
                        : 'No study'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Lowest Study Day</div>
                    <div className="mt-1 font-mono-tabular text-xl font-semibold text-amber-700 dark:text-amber-400">
                      {data.weekly.lowest_day ? `${data.weekly.lowest_day.hours}h` : '—'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {data.weekly.lowest_day
                        ? formatDateDisplay(data.weekly.lowest_day.date, settings.date_format)
                        : 'No study'}
                    </div>
                  </div>
                </div>
              </section>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Weekly Total Study Hours vs Weekly Target
                  </h3>
                  <div className="mt-4 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.weekly.series}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="week_label" fontSize={11} />
                        <YAxis fontSize={11} unit="h" />
                        <Tooltip />
                        <ReferenceLine y={data.weekly.weekly_target_hours} stroke="#16a34a" strokeDasharray="4 4" />
                        <Bar dataKey="total_hours" name="Weekly Hours" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Current Week Subject-wise Allocation
                  </h3>
                  {data.weekly.subject_allocation.length === 0 ? (
                    <div className="flex h-72 items-center justify-center text-xs text-slate-400">
                      No sessions logged in the current week yet.
                    </div>
                  ) : (
                    <div className="mt-4 h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.weekly.subject_allocation} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                          <XAxis type="number" fontSize={11} unit="h" />
                          <YAxis type="category" dataKey="code" fontSize={11} width={52} />
                          <Tooltip />
                          <Bar dataKey="hours" name="Hours" radius={[0, 4, 4, 0]}>
                            {data.weekly.subject_allocation.map((e) => (
                              <Cell key={e.code} fill={e.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* TAB C: MONTHLY ANALYTICS */}
          {tab === 'monthly' && (
            <div className="space-y-6">
              <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Current Month</div>
                    <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
                      {data.monthly.current_month_hours.toFixed(1)}h
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">vs Previous Month</div>
                    <div
                      className={`mt-1 font-mono-tabular text-2xl font-semibold ${
                        (data.monthly.month_delta_pct || 0) >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {data.monthly.month_delta_pct === null
                        ? '—'
                        : `${data.monthly.month_delta_pct >= 0 ? '+' : ''}${data.monthly.month_delta_pct}%`}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Prev: {data.monthly.previous_month_hours.toFixed(1)}h
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Avg Daily Hours</div>
                    <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
                      {data.monthly.avg_daily_hours.toFixed(2)}h
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Productive Days</div>
                    <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
                      {data.monthly.total_productive_days}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Consistency: {data.monthly.consistency_pct}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Target Achieved Days</div>
                    <div className="mt-1 font-mono-tabular text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
                      {data.monthly.target_achieved_days}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Longest Session</div>
                    <div className="mt-1 font-mono-tabular text-2xl font-semibold text-blue-700 dark:text-blue-400">
                      {data.monthly.longest_session_hours.toFixed(2)}h
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {data.monthly.longest_session_subject || '—'}
                    </div>
                  </div>
                </div>
              </section>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Monthly Study Volume Trend
                  </h3>
                  <div className="mt-4 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.monthly.series}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="month" fontSize={11} />
                        <YAxis fontSize={11} unit="h" />
                        <Tooltip />
                        <Bar dataKey="total_hours" name="Total Hours" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Current Month Subject Allocation
                  </h3>
                  {data.monthly.subject_allocation.length === 0 ? (
                    <div className="flex h-72 items-center justify-center text-xs text-slate-400">
                      No sessions logged in the current month yet.
                    </div>
                  ) : (
                    <div className="mt-4 h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={data.monthly.subject_allocation}
                            dataKey="hours"
                            nameKey="code"
                            innerRadius={56}
                            outerRadius={88}
                            paddingAngle={2}
                          >
                            {data.monthly.subject_allocation.map((entry) => (
                              <Cell key={entry.code} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(val) => `${Number(val).toFixed(2)}h`} />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* TAB D: SUBJECT-WISE ANALYTICS */}
          {tab === 'subject' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Lecture vs Self-Study vs Revision vs Practice Hours
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Stacked breakdown showing true active study depth per CA Final paper
                  </p>
                  <div className="mt-4 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.subjects}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="code" fontSize={11} />
                        <YAxis fontSize={11} unit="h" />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="lecture_hours" name="Lectures" stackId="a" fill="#2563eb" />
                        <Bar dataKey="self_study_hours" name="Self-study" stackId="a" fill="#0f766e" />
                        <Bar dataKey="revision_hours" name="Revision" stackId="a" fill="#d97706" />
                        <Bar dataKey="practice_hours" name="Practice & Mocks" stackId="a" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Planned vs Actual Study Hours by Subject
                  </h3>
                  <div className="mt-4 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.subjects}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="code" fontSize={11} />
                        <YAxis fontSize={11} unit="h" />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="planned_hours" name="Planned Hours" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="total_hours" name="Actual Hours (Period)" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Subject-wise Completion Progress
                </h3>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {data.subjects.map((s) => (
                    <div key={s.subject_id}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{s.code}</span>
                        <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                          {s.total_hours.toFixed(1)}h · {s.completion_pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.min(100, s.completion_pct)}%`, backgroundColor: s.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
