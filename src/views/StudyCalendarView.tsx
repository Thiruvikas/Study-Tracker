import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { AppSettings, CalendarDayCell, CalendarYearResponse, DayDetailPayload } from '../shared/types';
import { api } from '../lib/api';
import { formatDateDisplay, formatHMS, formatTimeDisplay, getTodayLocalDate } from '../lib/format';
import { Modal } from '../components/ui/Modal';
import { DailyRemarksModal } from '../components/DailyRemarksModal';

interface StudyCalendarViewProps {
  settings: AppSettings;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function intensityClass(level: CalendarDayCell['intensity']): string {
  switch (level) {
    case 0:
      return 'bg-slate-200/80 dark:bg-slate-800';
    case 1:
      return 'bg-emerald-100 dark:bg-emerald-950';
    case 2:
      return 'bg-emerald-300 dark:bg-emerald-800';
    case 3:
      return 'bg-emerald-500 dark:bg-emerald-600';
    case 4:
      return 'bg-emerald-700 dark:bg-emerald-500';
    case 5:
      return 'bg-blue-700 dark:bg-blue-400';
  }
}

export function StudyCalendarView({ settings, onNotify }: StudyCalendarViewProps) {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [data, setData] = useState<CalendarYearResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [hovered, setHovered] = useState<CalendarDayCell | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<DayDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [remarksDate, setRemarksDate] = useState<string | null>(null);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getCalendarYear(year, getTodayLocalDate());
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load study calendar.', 'error');
    } finally {
      setLoading(false);
    }
  }, [year, onNotify]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const openDate = async (dateStr: string) => {
    setDetailLoading(true);
    try {
      const d = await api.getDayDetail(dateStr);
      setSelectedDetail(d);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load day details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  // Arrange year days into 53 weekly columns (Sunday..Saturday or Monday..Sunday)
  const { weeks, monthMarkers } = useMemo(() => {
    if (!data || data.days.length === 0) return { weeks: [], monthMarkers: [] as Array<{ weekIdx: number; label: string }> };
    const startOnMon = settings.week_start_day === 'Monday';
    const firstDate = new Date(`${year}-01-01T00:00:00Z`);
    const rawDow = firstDate.getUTCDay(); // 0=Sun..6=Sat
    const leadingNulls = startOnMon ? (rawDow === 0 ? 6 : rawDow - 1) : rawDow;

    const padded: Array<CalendarDayCell | null> = [...Array(leadingNulls).fill(null), ...data.days];
    const cols: Array<Array<CalendarDayCell | null>> = [];
    for (let i = 0; i < padded.length; i += 7) {
      const chunk = padded.slice(i, i + 7);
      while (chunk.length < 7) chunk.push(null);
      cols.push(chunk);
    }

    const markers: Array<{ weekIdx: number; label: string }> = [];
    let lastMonth = -1;
    cols.forEach((col, wIdx) => {
      const firstReal = col.find((c) => c !== null);
      if (firstReal) {
        const m = Number(firstReal.date.slice(5, 7)) - 1;
        if (m !== lastMonth) {
          markers.push({ weekIdx: wIdx, label: MONTH_LABELS[m] });
          lastMonth = m;
        }
      }
    });

    return { weeks: cols, monthMarkers: markers };
  }, [data, year, settings.week_start_day]);

  const weekdayLabels =
    settings.week_start_day === 'Monday'
      ? ['Mon', '', 'Wed', '', 'Fri', '', 'Sun']
      : ['Sun', '', 'Tue', '', 'Thu', '', 'Sat'];

  const streaks = data?.streaks;
  const th = data?.thresholds || settings.heatmap_thresholds;

  return (
    <div className="space-y-6">
      {/* Streak KPI Strip */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Study Streak &amp; Consistency Indicators
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Productive day threshold: {settings.min_productive_hours}h · Daily target: {settings.daily_target_hours}h · Historical records are permanently preserved when streaks reset
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Current Streak</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-blue-700 dark:text-blue-400">
              {streaks ? `${streaks.current_streak}d` : '—'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Consecutive productive</div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Longest Streak</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {streaks ? `${streaks.longest_streak}d` : '—'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">All-time personal best</div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Productive Days</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {streaks ? streaks.total_productive_days : '—'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">≥ {settings.min_productive_hours}h studied</div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Monthly Consistency</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
              {streaks ? `${streaks.monthly_consistency_pct.toFixed(1)}%` : '—'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Current month ratio</div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Target Achieved</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {streaks ? streaks.target_achieved_days : '—'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Days ≥ {settings.daily_target_hours}h</div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Target Exceeded</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {streaks ? streaks.target_exceeded_days : '—'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Days &gt; {settings.daily_target_hours}h</div>
          </div>
        </div>
      </section>

      {/* GitHub-style Annual Heatmap */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {year} Study Intensity Heatmap
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {hovered
                ? `${formatDateDisplay(hovered.date, settings.date_format)} · ${hovered.hours.toFixed(2)}h studied · ${hovered.sessions} session${hovered.sessions === 1 ? '' : 's'}${hovered.tasks_completed > 0 ? ` · ${hovered.tasks_completed} tasks done` : ''}`
                : 'Click any date tile to inspect study sessions, subjects, daily remarks, completed tasks, and learning journal.'}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setYear((y) => y - 1)}
              aria-label="Previous year"
              className="rounded-md p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2.5 font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100">
              {year}
            </span>
            <button
              type="button"
              onClick={() => setYear((y) => y + 1)}
              aria-label="Next year"
              className="rounded-md p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="mt-6 h-40 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
        ) : (
          <div className="mt-5 overflow-x-auto pb-2">
            <div className="inline-block min-w-max">
              {/* Month Labels */}
              <div className="mb-1.5 flex pl-9 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {weeks.map((_, wIdx) => {
                  const m = monthMarkers.find((mk) => mk.weekIdx === wIdx);
                  return (
                    <div key={wIdx} className="w-[15px] shrink-0 text-left">
                      {m ? m.label : ''}
                    </div>
                  );
                })}
              </div>

              {/* Grid: Weekday axis + 53 weekly columns */}
              <div className="flex gap-1">
                <div className="flex w-8 flex-col justify-between py-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                  {weekdayLabels.map((lbl, idx) => (
                    <span key={idx} className="h-[13px] leading-[13px]">
                      {lbl}
                    </span>
                  ))}
                </div>

                <div className="flex gap-[3px]">
                  {weeks.map((col, wIdx) => (
                    <div key={wIdx} className="flex flex-col gap-[3px]">
                      {col.map((cell, rIdx) => {
                        if (!cell) {
                          return <div key={rIdx} className="h-[12px] w-[12px]" />;
                        }
                        return (
                          <button
                            key={cell.date}
                            type="button"
                            onMouseEnter={() => setHovered(cell)}
                            onMouseLeave={() => setHovered(null)}
                            onClick={() => openDate(cell.date)}
                            aria-label={`${cell.date}: ${cell.hours} hours`}
                            className={`h-[12px] w-[12px] rounded-[2px] transition-transform hover:scale-125 focus:outline-none focus:ring-2 focus:ring-blue-600 ${intensityClass(
                              cell.intensity
                            )}`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Intensity Legend */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>Thresholds can be customised anytime in Settings.</span>
          <div className="flex flex-wrap items-center gap-3">
            {[
              { lvl: 0 as const, label: '0h' },
              { lvl: 1 as const, label: `<${th.low_max}h` },
              { lvl: 2 as const, label: `${th.low_max}–${th.moderate_max}h` },
              { lvl: 3 as const, label: `${th.moderate_max}–${th.high_max}h` },
              { lvl: 4 as const, label: `${th.high_max}–${th.very_high_max}h` },
              { lvl: 5 as const, label: `${th.very_high_max}h+` },
            ].map((item) => (
              <div key={item.lvl} className="flex items-center gap-1.5">
                <span className={`inline-block h-3 w-3 rounded-[2px] ${intensityClass(item.lvl)}`} />
                <span className="font-mono-tabular text-[11px]">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Date Detail Modal */}
      <Modal
        open={Boolean(selectedDetail) || detailLoading}
        onClose={() => setSelectedDetail(null)}
        title={
          selectedDetail
            ? `${formatDateDisplay(selectedDetail.date, settings.date_format)} (${selectedDetail.summary.day_of_week})`
            : 'Loading Date Summary...'
        }
        subtitle={
          selectedDetail
            ? `${selectedDetail.summary.actual_hours.toFixed(2)}h studied · Target ${selectedDetail.summary.target_hours.toFixed(1)}h · ${selectedDetail.summary.status}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {detailLoading || !selectedDetail ? (
          <div className="h-40 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
        ) : (
          <div className="space-y-5">
            {/* Subject Distribution */}
            {selectedDetail.summary.subject_distribution.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Subject Allocation</h3>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {selectedDetail.summary.subject_distribution.map((sd) => (
                    <span key={sd.subject_id} className="font-mono-tabular">
                      <strong>{sd.subject_code}</strong>: {sd.hours.toFixed(2)}h
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Sessions */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Study Sessions ({selectedDetail.sessions.length})
              </h3>
              {selectedDetail.sessions.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">No sessions recorded on this date.</p>
              ) : (
                <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {selectedDetail.sessions.map((s) => (
                    <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div>
                        <strong>{s.subject_code}</strong>
                        {s.chapter ? ` · ${s.chapter}` : ''} · {s.activity_type}
                      </div>
                      <div className="font-mono-tabular">
                        {formatTimeDisplay(s.start_time, settings.time_format)} –{' '}
                        {formatTimeDisplay(s.end_time, settings.time_format)} · <strong>{formatHMS(s.actual_seconds)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Tasks */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Tasks ({selectedDetail.tasks.length})
              </h3>
              {selectedDetail.tasks.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">No tasks scheduled or completed on this date.</p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {selectedDetail.tasks.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2 dark:border-slate-800">
                      <span className={t.status === 'Completed' ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}>
                        {t.subject_code} · {t.description}
                      </span>
                      <span className="font-medium text-slate-500 dark:text-slate-400">{t.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Remarks */}
            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Daily Remarks</h3>
                <button
                  type="button"
                  onClick={() => setRemarksDate(selectedDetail.date)}
                  className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                >
                  {selectedDetail.remarks ? 'Edit Remarks' : 'Add Remarks'}
                </button>
              </div>
              {selectedDetail.remarks ? (
                <p className="mt-1.5 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
                  {[
                    selectedDetail.remarks.general_observations,
                    selectedDetail.remarks.personal_reflections,
                    selectedDetail.remarks.areas_for_improvement,
                  ]
                    .filter(Boolean)
                    .join('\n\n') || 'Remarks saved.'}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">No remarks saved for this date.</p>
              )}
            </div>

            {/* Learning Journal */}
            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Learning Journal ({selectedDetail.journal.length})
              </h3>
              {selectedDetail.journal.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">No learning journal entries on this date.</p>
              ) : (
                <div className="mt-2 space-y-2.5">
                  {selectedDetail.journal.map((j) => (
                    <div key={j.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {j.subject_code ? `${j.subject_code} — ${j.subject_name}` : 'General'}
                      </div>
                      {j.topics_covered && <p className="mt-1 text-slate-600 dark:text-slate-300">Topics: {j.topics_covered}</p>}
                      {j.key_learnings && <p className="mt-1 text-slate-600 dark:text-slate-300">Key Learnings: {j.key_learnings}</p>}
                      {j.achievements && <p className="mt-1 text-emerald-700 dark:text-emerald-400">Achievements: {j.achievements}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <DailyRemarksModal
        open={Boolean(remarksDate)}
        date={remarksDate || getTodayLocalDate()}
        initialRemarks={selectedDetail?.remarks || null}
        settings={settings}
        onClose={() => setRemarksDate(null)}
        onSaved={() => {
          loadCalendar();
          if (remarksDate) openDate(remarksDate);
        }}
        onNotify={onNotify}
      />
    </div>
  );
}
