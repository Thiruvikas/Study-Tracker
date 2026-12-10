import Database from 'better-sqlite3';
import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import {
  closeDb,
  DATA_DIR,
  DB_PATH,
  formatDateUTC,
  getAnalytics,
  getDailyHistory,
  getDb,
  getSettings,
  getSubjectsWithProgress,
  recomputeAllDailySummaries,
  recordBackupHistory,
} from './db.ts';
import type {
  DailyRemarksRecord,
  DailyTask,
  LearningJournalEntry,
  StudySession,
} from '../src/shared/types.ts';

export type ExportType =
  | 'complete'
  | 'daily_summaries'
  | 'sessions'
  | 'subjects'
  | 'tasks'
  | 'journal'
  | 'remarks'
  | 'weekly'
  | 'monthly'
  | 'database_tables';

export interface ExportFilters {
  type: ExportType;
  scope: 'all' | 'filtered';
  from?: string;
  to?: string;
  subjectId?: number;
  activityType?: string;
  today?: string;
}

function formatDurationHMS(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatIsoClock(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function styleWorksheet(
  ws: ExcelJS.Worksheet,
  columnDefs: Array<{ header: string; key: string; width: number; numFmt?: string; wrap?: boolean }>
): void {
  ws.columns = columnDefs.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width,
  }));

  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columnDefs.length },
  };

  const headerRow = ws.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF334155' } },
      bottom: { style: 'medium', color: { argb: 'FF1E3A8A' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  columnDefs.forEach((col, idx) => {
    const excelCol = ws.getColumn(idx + 1);
    if (col.numFmt) {
      excelCol.numFmt = col.numFmt;
    }
  });
}

function applyRowStyling(
  ws: ExcelJS.Worksheet,
  wrapCols: number[] = [],
  statusColIndex?: number,
  pctColLetter?: string
): void {
  const rowCount = ws.rowCount;
  for (let r = 2; r <= rowCount; r++) {
    const row = ws.getRow(r);
    const isAlt = r % 2 === 1;
    row.eachCell({ includeEmpty: true }, (cell, colNum) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        vertical: 'top',
        horizontal: typeof cell.value === 'number' ? 'right' : 'left',
        wrapText: wrapCols.includes(colNum),
      };
      cell.border = {
        top: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        left: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      };
      if (isAlt) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }

      if (statusColIndex && colNum === statusColIndex && typeof cell.value === 'string') {
        const val = cell.value.toLowerCase();
        if (val.includes('exceed') || val.includes('achieved') || val.includes('completed') || val === 'yes') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } };
        } else if (val.includes('productive') || val.includes('progress')) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF92400E' } };
        } else if (val.includes('below') || val.includes('not started') || val === 'no') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
        }
      }
    });
  }

  if (pctColLetter && rowCount >= 2) {
    ws.addConditionalFormatting({
      ref: `${pctColLetter}2:${pctColLetter}${rowCount}`,
      rules: [
        {
          type: 'cellIs',
          operator: 'greaterThan',
          priority: 1,
          formulae: [99.99],
          style: {
            fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDCFCE7' } },
            font: { bold: true, color: { argb: 'FF166534' } },
          },
        },
        {
          type: 'cellIs',
          operator: 'between',
          priority: 2,
          formulae: [60, 99.99],
          style: {
            fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEF3C7' } },
            font: { color: { argb: 'FF92400E' } },
          },
        },
        {
          type: 'cellIs',
          operator: 'lessThan',
          priority: 3,
          formulae: [60],
          style: {
            fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEE2E2' } },
            font: { color: { argb: 'FF991B1B' } },
          },
        },
      ],
    });
  }
}

function queryFilteredData(filters: ExportFilters) {
  const db = getDb();
  const isFiltered = filters.scope === 'filtered';
  const from = isFiltered ? filters.from : undefined;
  const to = isFiltered ? filters.to : undefined;
  const subjectId = isFiltered ? filters.subjectId : undefined;
  const activityType = isFiltered ? filters.activityType : undefined;
  const today = filters.today || formatDateUTC(new Date());

  // Sessions
  const sWhere: string[] = [];
  const sParams: Array<string | number> = [];
  if (from) {
    sWhere.push('s.study_date >= ?');
    sParams.push(from);
  }
  if (to) {
    sWhere.push('s.study_date <= ?');
    sParams.push(to);
  }
  if (subjectId) {
    sWhere.push('s.subject_id = ?');
    sParams.push(subjectId);
  }
  if (activityType) {
    sWhere.push('s.activity_type = ?');
    sParams.push(activityType);
  }

  const sessions = db
    .prepare(
      `SELECT s.*, sub.code as subject_code, sub.name as subject_name
       FROM study_sessions s
       JOIN subjects sub ON sub.id = s.subject_id
       ${sWhere.length ? 'WHERE ' + sWhere.join(' AND ') : ''}
       ORDER BY s.study_date DESC, s.start_time ASC`
    )
    .all(...sParams) as StudySession[];

  // Daily History
  const dailySummaries = getDailyHistory({ from, to, subjectId });

  // Subjects
  const allSubjects = getSubjectsWithProgress(today);
  const subjects = subjectId ? allSubjects.filter((s) => s.id === subjectId) : allSubjects;

  // Tasks
  const tWhere: string[] = [];
  const tParams: Array<string | number> = [];
  if (from) {
    tWhere.push('t.planned_date >= ?');
    tParams.push(from);
  }
  if (to) {
    tWhere.push('t.planned_date <= ?');
    tParams.push(to);
  }
  if (subjectId) {
    tWhere.push('t.subject_id = ?');
    tParams.push(subjectId);
  }
  const tasks = db
    .prepare(
      `SELECT t.*, sub.code as subject_code, sub.name as subject_name
       FROM daily_tasks t
       JOIN subjects sub ON sub.id = t.subject_id
       ${tWhere.length ? 'WHERE ' + tWhere.join(' AND ') : ''}
       ORDER BY t.planned_date DESC, t.id DESC`
    )
    .all(...tParams) as DailyTask[];

  // Journal
  const jWhere: string[] = [];
  const jParams: Array<string | number> = [];
  if (from) {
    jWhere.push('j.entry_date >= ?');
    jParams.push(from);
  }
  if (to) {
    jWhere.push('j.entry_date <= ?');
    jParams.push(to);
  }
  if (subjectId) {
    jWhere.push('j.subject_id = ?');
    jParams.push(subjectId);
  }
  const journal = db
    .prepare(
      `SELECT j.*, sub.code as subject_code, sub.name as subject_name
       FROM learning_journal j
       LEFT JOIN subjects sub ON sub.id = j.subject_id
       ${jWhere.length ? 'WHERE ' + jWhere.join(' AND ') : ''}
       ORDER BY j.entry_date DESC, j.id DESC`
    )
    .all(...jParams) as LearningJournalEntry[];

  // Remarks
  const rWhere: string[] = [];
  const rParams: string[] = [];
  if (from) {
    rWhere.push('study_date >= ?');
    rParams.push(from);
  }
  if (to) {
    rWhere.push('study_date <= ?');
    rParams.push(to);
  }
  const remarks = db
    .prepare(
      `SELECT * FROM daily_remarks
       ${rWhere.length ? 'WHERE ' + rWhere.join(' AND ') : ''}
       ORDER BY study_date DESC`
    )
    .all(...rParams) as DailyRemarksRecord[];

  // Analytics range for Weekly & Monthly sheets
  const minSessionDate =
    from ||
    (db.prepare('SELECT MIN(study_date) as d FROM study_sessions').get() as { d: string | null }).d ||
    today;
  const maxSessionDate =
    to ||
    (db.prepare('SELECT MAX(study_date) as d FROM study_sessions').get() as { d: string | null }).d ||
    today;
  const analytics = getAnalytics(minSessionDate, maxSessionDate, subjectId || null);

  return {
    sessions,
    dailySummaries,
    subjects,
    tasks,
    journal,
    remarks,
    analytics,
    settings: getSettings(),
  };
}

function addDailySummarySheet(wb: ExcelJS.Workbook, dailySummaries: ReturnType<typeof getDailyHistory>): void {
  const ws = wb.addWorksheet('Daily Summary');
  styleWorksheet(ws, [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Day', key: 'day', width: 13 },
    { header: 'Daily Target (Hrs)', key: 'target', width: 18, numFmt: '0.00' },
    { header: 'Actual Study Hours', key: 'actual', width: 19, numFmt: '0.00' },
    { header: 'Target Achievement %', key: 'pct', width: 20, numFmt: '0.0"%"' },
    { header: 'Number of Sessions', key: 'sessions', width: 18, numFmt: '0' },
    { header: 'Productive Day Status', key: 'status', width: 20 },
    { header: 'Daily Remarks', key: 'remarks', width: 44, wrap: true },
  ]);

  for (const d of dailySummaries) {
    const remarkSummary = d.remarks
      ? [d.remarks.general_observations, d.remarks.personal_reflections, d.remarks.areas_for_improvement]
          .filter(Boolean)
          .join(' | ')
      : '';
    ws.addRow({
      date: d.study_date,
      day: d.day_of_week,
      target: d.target_hours,
      actual: d.actual_hours,
      pct: d.achievement_pct,
      sessions: d.session_count,
      status: d.status,
      remarks: remarkSummary,
    });
  }
  applyRowStyling(ws, [8], 7, 'E');
}

function addSessionsSheet(wb: ExcelJS.Workbook, sessions: StudySession[]): void {
  const ws = wb.addWorksheet('Study Session Logs');
  styleWorksheet(ws, [
    { header: 'Session ID', key: 'id', width: 12, numFmt: '0' },
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Subject', key: 'subject', width: 26 },
    { header: 'Chapter / Topic', key: 'chapter', width: 26, wrap: true },
    { header: 'Activity Type', key: 'activity', width: 18 },
    { header: 'Start Time', key: 'start', width: 20 },
    { header: 'End Time', key: 'end', width: 20 },
    { header: 'Paused Duration', key: 'paused', width: 16 },
    { header: 'Actual Study Duration', key: 'actual_hms', width: 20 },
    { header: 'Actual Hours', key: 'actual_hrs', width: 14, numFmt: '0.00' },
    { header: 'Session Remarks', key: 'remarks', width: 38, wrap: true },
  ]);

  for (const s of sessions) {
    ws.addRow({
      id: s.id,
      date: s.study_date,
      subject: s.subject_code ? `${s.subject_code} – ${s.subject_name}` : String(s.subject_id),
      chapter: s.chapter,
      activity: s.activity_type,
      start: formatIsoClock(s.start_time),
      end: formatIsoClock(s.end_time),
      paused: formatDurationHMS(s.paused_seconds),
      actual_hms: formatDurationHMS(s.actual_seconds),
      actual_hrs: Number((s.actual_seconds / 3600).toFixed(2)),
      remarks: s.remarks,
    });
  }
  applyRowStyling(ws, [4, 11]);
}

function addSubjectsSheet(wb: ExcelJS.Workbook, subjects: ReturnType<typeof getSubjectsWithProgress>): void {
  const ws = wb.addWorksheet('Subject-wise Summary');
  styleWorksheet(ws, [
    { header: 'Subject', key: 'subject', width: 36 },
    { header: 'Planned Lecture Hours', key: 'planned_lec', width: 20, numFmt: '0.00' },
    { header: 'Completed Lecture Hours', key: 'comp_lec', width: 22, numFmt: '0.00' },
    { header: 'Remaining Lecture Hours', key: 'rem_lec', width: 22, numFmt: '0.00' },
    { header: 'Self-study Hours', key: 'self_study', width: 17, numFmt: '0.00' },
    { header: 'Revision Hours', key: 'revision', width: 16, numFmt: '0.00' },
    { header: 'Total Actual Hours', key: 'total_actual', width: 18, numFmt: '0.00' },
    { header: 'Completion Percentage', key: 'pct', width: 20, numFmt: '0.0"%"' },
    { header: 'Chapters Completed', key: 'chapters', width: 18 },
    { header: 'Status', key: 'status', width: 16 },
  ]);

  for (const s of subjects) {
    ws.addRow({
      subject: `${s.code} – ${s.name}`,
      planned_lec: s.planned_lecture_hours,
      comp_lec: s.completed_lecture_hours_total,
      rem_lec: s.remaining_lecture_hours,
      self_study: s.logged_self_study_hours,
      revision: s.logged_revision_hours,
      total_actual: s.total_actual_hours,
      pct: s.overall_completion_pct,
      chapters: `${s.completed_chapters} / ${s.total_chapters}`,
      status: s.prep_status,
    });
  }
  applyRowStyling(ws, [1], 10, 'H');
}

function addTasksSheet(wb: ExcelJS.Workbook, tasks: DailyTask[]): void {
  const ws = wb.addWorksheet('Daily Task Tracker');
  styleWorksheet(ws, [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Subject', key: 'subject', width: 24 },
    { header: 'Task Description', key: 'desc', width: 40, wrap: true },
    { header: 'Task Category', key: 'category', width: 26 },
    { header: 'Chapter / Topic', key: 'chapter', width: 22 },
    { header: 'Planned Date', key: 'planned', width: 14 },
    { header: 'Completion Status', key: 'status', width: 18 },
    { header: 'Completion Date', key: 'completed', width: 16 },
    { header: 'Remarks', key: 'remarks', width: 32, wrap: true },
  ]);

  for (const t of tasks) {
    ws.addRow({
      date: t.planned_date,
      subject: t.subject_code ? `${t.subject_code} – ${t.subject_name}` : String(t.subject_id),
      desc: t.description,
      category: t.category,
      chapter: t.chapter,
      planned: t.planned_date,
      status: t.status,
      completed: t.completed_date || '',
      remarks: t.remarks,
    });
  }
  applyRowStyling(ws, [3, 9], 7);
}

function addJournalSheet(wb: ExcelJS.Workbook, journal: LearningJournalEntry[]): void {
  const ws = wb.addWorksheet('Learning Journal');
  styleWorksheet(ws, [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Subject', key: 'subject', width: 24 },
    { header: 'Topics Covered', key: 'topics', width: 34, wrap: true },
    { header: 'Key Learnings', key: 'learnings', width: 42, wrap: true },
    { header: 'Achievements', key: 'achievements', width: 34, wrap: true },
    { header: 'Challenges Faced', key: 'challenges', width: 34, wrap: true },
    { header: "Tomorrow's Priorities", key: 'priorities', width: 34, wrap: true },
  ]);

  for (const j of journal) {
    ws.addRow({
      date: j.entry_date,
      subject: j.subject_code ? `${j.subject_code} – ${j.subject_name}` : 'General',
      topics: j.topics_covered,
      learnings: j.key_learnings,
      achievements: j.achievements,
      challenges: j.challenges_faced,
      priorities: j.tomorrows_priorities,
    });
  }
  applyRowStyling(ws, [3, 4, 5, 6, 7]);
}

function addRemarksSheet(wb: ExcelJS.Workbook, remarks: DailyRemarksRecord[]): void {
  const ws = wb.addWorksheet('Daily Remarks');
  styleWorksheet(ws, [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Remarks (General & Reflections)', key: 'remarks', width: 40, wrap: true },
    { header: 'Productivity Observations & Distractions', key: 'obs', width: 40, wrap: true },
    { header: 'Areas for Improvement', key: 'improve', width: 36, wrap: true },
    { header: 'Important Events', key: 'events', width: 32, wrap: true },
  ]);

  for (const r of remarks) {
    ws.addRow({
      date: r.study_date,
      remarks: [r.general_observations, r.personal_reflections].filter(Boolean).join('\n'),
      obs: [r.reduced_productivity_reasons, r.distractions].filter(Boolean).join('\n'),
      improve: r.areas_for_improvement,
      events: r.important_events,
    });
  }
  applyRowStyling(ws, [2, 3, 4, 5]);
}

function addWeeklySheet(wb: ExcelJS.Workbook, weeklySeries: ReturnType<typeof getAnalytics>['weekly']['series']): void {
  const ws = wb.addWorksheet('Weekly Analytics');
  styleWorksheet(ws, [
    { header: 'Week Starting', key: 'week', width: 16 },
    { header: 'Total Study Hours', key: 'total', width: 18, numFmt: '0.00' },
    { header: 'Average Daily Study Hours', key: 'avg', width: 24, numFmt: '0.00' },
    { header: 'Weekly Target (Hrs)', key: 'target', width: 18, numFmt: '0.00' },
    { header: 'Achievement Percentage', key: 'pct', width: 22, numFmt: '0.0"%"' },
    { header: 'Productive Days', key: 'prod', width: 16, numFmt: '0' },
  ]);

  for (const w of weeklySeries) {
    ws.addRow({
      week: w.week_start,
      total: w.total_hours,
      avg: w.avg_daily_hours,
      target: w.target_hours,
      pct: w.achievement_pct,
      prod: w.productive_days,
    });
  }
  applyRowStyling(ws, [], undefined, 'E');
}

function addMonthlySheet(wb: ExcelJS.Workbook, monthlySeries: ReturnType<typeof getAnalytics>['monthly']['series']): void {
  const ws = wb.addWorksheet('Monthly Analytics');
  styleWorksheet(ws, [
    { header: 'Month', key: 'month', width: 14 },
    { header: 'Total Study Hours', key: 'total', width: 18, numFmt: '0.00' },
    { header: 'Average Daily Study Hours', key: 'avg', width: 24, numFmt: '0.00' },
    { header: 'Productive Days', key: 'prod', width: 16, numFmt: '0' },
    { header: 'Target Achieved Days', key: 'achieved', width: 20, numFmt: '0' },
    { header: 'Consistency Percentage', key: 'consistency', width: 22, numFmt: '0.0"%"' },
  ]);

  for (const m of monthlySeries) {
    ws.addRow({
      month: m.month,
      total: m.total_hours,
      avg: m.avg_daily_hours,
      prod: m.productive_days,
      achieved: m.target_achieved_days,
      consistency: m.consistency_pct,
    });
  }
  applyRowStyling(ws, [], undefined, 'F');
}

export async function generateExcelWorkbook(filters: ExportFilters): Promise<{ buffer: Buffer; filename: string }> {
  const data = queryFilteredData(filters);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'CA Final Study Tracker';
  wb.created = new Date();

  switch (filters.type) {
    case 'complete':
      addDailySummarySheet(wb, data.dailySummaries);
      addSessionsSheet(wb, data.sessions);
      addSubjectsSheet(wb, data.subjects);
      addTasksSheet(wb, data.tasks);
      addJournalSheet(wb, data.journal);
      addRemarksSheet(wb, data.remarks);
      addWeeklySheet(wb, data.analytics.weekly.series);
      addMonthlySheet(wb, data.analytics.monthly.series);
      break;
    case 'database_tables':
      addDailySummarySheet(wb, data.dailySummaries);
      addSessionsSheet(wb, data.sessions);
      addSubjectsSheet(wb, data.subjects);
      addTasksSheet(wb, data.tasks);
      addJournalSheet(wb, data.journal);
      addRemarksSheet(wb, data.remarks);
      addWeeklySheet(wb, data.analytics.weekly.series);
      addMonthlySheet(wb, data.analytics.monthly.series);
      {
        const ws = wb.addWorksheet('App Settings');
        styleWorksheet(ws, [
          { header: 'Setting Key', key: 'key', width: 28 },
          { header: 'Configured Value', key: 'value', width: 52, wrap: true },
        ]);
        for (const [k, v] of Object.entries(data.settings)) {
          ws.addRow({ key: k, value: typeof v === 'object' ? JSON.stringify(v) : String(v) });
        }
        applyRowStyling(ws, [2]);
      }
      break;
    case 'daily_summaries':
      addDailySummarySheet(wb, data.dailySummaries);
      break;
    case 'sessions':
      addSessionsSheet(wb, data.sessions);
      break;
    case 'subjects':
      addSubjectsSheet(wb, data.subjects);
      break;
    case 'tasks':
      addTasksSheet(wb, data.tasks);
      break;
    case 'journal':
      addJournalSheet(wb, data.journal);
      break;
    case 'remarks':
      addRemarksSheet(wb, data.remarks);
      break;
    case 'weekly':
      addWeeklySheet(wb, data.analytics.weekly.series);
      break;
    case 'monthly':
      addMonthlySheet(wb, data.analytics.monthly.series);
      break;
  }

  const arrayBuf = await wb.xlsx.writeBuffer();
  const buffer = Buffer.from(arrayBuf);
  const stamp = formatDateUTC(new Date());
  const filename = `ca_final_${filters.type}_${stamp}.xlsx`;
  recordBackupHistory('xlsx', filename, buffer.length);
  return { buffer, filename };
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

export function generateCsvExport(filters: ExportFilters): { content: string; filename: string } {
  const data = queryFilteredData(filters);
  let csv = '';

  switch (filters.type) {
    case 'daily_summaries':
      csv = toCsv(
        ['Date', 'Day', 'Daily Target', 'Actual Study Hours', 'Target Achievement %', 'Number of Sessions', 'Productive Day Status', 'Daily Remarks'],
        data.dailySummaries.map((d) => [
          d.study_date,
          d.day_of_week,
          d.target_hours,
          d.actual_hours,
          d.achievement_pct,
          d.session_count,
          d.status,
          d.remarks ? [d.remarks.general_observations, d.remarks.personal_reflections].filter(Boolean).join(' | ') : '',
        ])
      );
      break;
    case 'subjects':
      csv = toCsv(
        ['Subject', 'Planned Lecture Hours', 'Completed Lecture Hours', 'Remaining Lecture Hours', 'Self-study Hours', 'Revision Hours', 'Total Actual Hours', 'Completion %'],
        data.subjects.map((s) => [
          `${s.code} - ${s.name}`,
          s.planned_lecture_hours,
          s.completed_lecture_hours_total,
          s.remaining_lecture_hours,
          s.logged_self_study_hours,
          s.logged_revision_hours,
          s.total_actual_hours,
          s.overall_completion_pct,
        ])
      );
      break;
    case 'tasks':
      csv = toCsv(
        ['Date', 'Subject', 'Task Description', 'Task Category', 'Planned Date', 'Completion Status', 'Completion Date', 'Remarks'],
        data.tasks.map((t) => [
          t.planned_date,
          t.subject_code ? `${t.subject_code} - ${t.subject_name}` : t.subject_id,
          t.description,
          t.category,
          t.planned_date,
          t.status,
          t.completed_date || '',
          t.remarks,
        ])
      );
      break;
    case 'journal':
      csv = toCsv(
        ['Date', 'Subject', 'Topics Covered', 'Key Learnings', 'Achievements', 'Challenges Faced', "Tomorrow's Priorities"],
        data.journal.map((j) => [
          j.entry_date,
          j.subject_code ? `${j.subject_code} - ${j.subject_name}` : 'General',
          j.topics_covered,
          j.key_learnings,
          j.achievements,
          j.challenges_faced,
          j.tomorrows_priorities,
        ])
      );
      break;
    case 'remarks':
      csv = toCsv(
        ['Date', 'General Observations', 'Reduced Productivity Reasons', 'Distractions', 'Personal Reflections', 'Areas for Improvement', 'Important Events'],
        data.remarks.map((r) => [
          r.study_date,
          r.general_observations,
          r.reduced_productivity_reasons,
          r.distractions,
          r.personal_reflections,
          r.areas_for_improvement,
          r.important_events,
        ])
      );
      break;
    case 'weekly':
      csv = toCsv(
        ['Week', 'Total Study Hours', 'Average Daily Study Hours', 'Weekly Target', 'Achievement %', 'Productive Days'],
        data.analytics.weekly.series.map((w) => [
          w.week_start,
          w.total_hours,
          w.avg_daily_hours,
          w.target_hours,
          w.achievement_pct,
          w.productive_days,
        ])
      );
      break;
    case 'monthly':
      csv = toCsv(
        ['Month', 'Total Study Hours', 'Average Daily Study Hours', 'Productive Days', 'Target Achieved Days', 'Consistency %'],
        data.analytics.monthly.series.map((m) => [
          m.month,
          m.total_hours,
          m.avg_daily_hours,
          m.productive_days,
          m.target_achieved_days,
          m.consistency_pct,
        ])
      );
      break;
    case 'sessions':
    case 'complete':
    case 'database_tables':
    default:
      csv = toCsv(
        ['Session ID', 'Date', 'Subject', 'Chapter / Topic', 'Activity Type', 'Start Time', 'End Time', 'Paused Duration', 'Actual Study Duration', 'Actual Hours', 'Session Remarks'],
        data.sessions.map((s) => [
          s.id,
          s.study_date,
          s.subject_code ? `${s.subject_code} - ${s.subject_name}` : s.subject_id,
          s.chapter,
          s.activity_type,
          formatIsoClock(s.start_time),
          formatIsoClock(s.end_time),
          formatDurationHMS(s.paused_seconds),
          formatDurationHMS(s.actual_seconds),
          Number((s.actual_seconds / 3600).toFixed(2)),
          s.remarks,
        ])
      );
      break;
  }

  const stamp = formatDateUTC(new Date());
  const filename = `ca_final_${filters.type}_${stamp}.csv`;
  recordBackupHistory('csv', filename, Buffer.byteLength(csv, 'utf8'));
  return { content: csv, filename };
}

export function createJsonBackup(): { json: string; filename: string } {
  const db = getDb();
  const payload = {
    version: 1,
    exported_at: new Date().toISOString(),
    application: 'CA Final Study Tracker',
    tables: {
      subjects: db.prepare('SELECT * FROM subjects').all(),
      subject_progress: db.prepare('SELECT * FROM subject_progress').all(),
      study_sessions: db.prepare('SELECT * FROM study_sessions').all(),
      daily_summaries: db.prepare('SELECT * FROM daily_summaries').all(),
      daily_remarks: db.prepare('SELECT * FROM daily_remarks').all(),
      daily_tasks: db.prepare('SELECT * FROM daily_tasks').all(),
      learning_journal: db.prepare('SELECT * FROM learning_journal').all(),
      study_targets: db.prepare('SELECT * FROM study_targets').all(),
      app_settings: db.prepare('SELECT * FROM app_settings').all(),
    },
  };
  const json = JSON.stringify(payload, null, 2);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `ca_final_backup_${stamp}.json`;
  recordBackupHistory('json', filename, Buffer.byteLength(json, 'utf8'));
  return { json, filename };
}

export function restoreJsonBackup(payload: unknown): { restored_tables: Record<string, number> } {
  if (!payload || typeof payload !== 'object' || !('tables' in payload)) {
    throw new Error('Invalid JSON backup structure: missing tables object.');
  }
  const tables = (payload as { tables: Record<string, unknown[]> }).tables;
  if (!tables || typeof tables !== 'object' || !Array.isArray(tables.subjects)) {
    throw new Error('Invalid JSON backup: subjects table array is required.');
  }

  const db = getDb();
  const counts: Record<string, number> = {};

  const tx = db.transaction(() => {
    db.exec(`
      DELETE FROM active_timer;
      DELETE FROM study_sessions;
      DELETE FROM daily_tasks;
      DELETE FROM learning_journal;
      DELETE FROM daily_remarks;
      DELETE FROM daily_summaries;
      DELETE FROM subject_progress;
      DELETE FROM subjects;
      DELETE FROM study_targets;
      DELETE FROM app_settings;
    `);

    const insertSubject = db.prepare(
      'INSERT INTO subjects (id, code, name, color, display_order, is_active, chapters_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const r of (tables.subjects || []) as Array<Record<string, unknown>>) {
      insertSubject.run(
        r.id,
        String(r.code || ''),
        String(r.name || ''),
        String(r.color || '#1D4ED8'),
        Number(r.display_order || 1),
        Number(r.is_active ?? 1),
        String(r.chapters_json || '[]'),
        String(r.created_at || new Date().toISOString()),
        String(r.updated_at || new Date().toISOString())
      );
    }
    counts.subjects = (tables.subjects || []).length;

    const insertProg = db.prepare(
      `INSERT INTO subject_progress (subject_id, planned_lecture_hours, completed_lecture_hours_manual, planned_self_study_hours, planned_revision_hours, target_completion_date, total_chapters, completed_chapters, prep_status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of (tables.subject_progress || []) as Array<Record<string, unknown>>) {
      insertProg.run(
        r.subject_id,
        Number(r.planned_lecture_hours || 0),
        Number(r.completed_lecture_hours_manual || 0),
        Number(r.planned_self_study_hours || 0),
        Number(r.planned_revision_hours || 0),
        r.target_completion_date ? String(r.target_completion_date) : null,
        Number(r.total_chapters || 0),
        Number(r.completed_chapters || 0),
        String(r.prep_status || 'Not Started'),
        String(r.updated_at || new Date().toISOString())
      );
    }
    counts.subject_progress = (tables.subject_progress || []).length;

    const insertSession = db.prepare(
      `INSERT INTO study_sessions (id, study_date, subject_id, chapter, activity_type, start_time, end_time, paused_seconds, actual_seconds, remarks, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of (tables.study_sessions || []) as Array<Record<string, unknown>>) {
      insertSession.run(
        r.id,
        String(r.study_date),
        Number(r.subject_id),
        String(r.chapter || ''),
        String(r.activity_type || 'Self-study'),
        String(r.start_time),
        String(r.end_time),
        Number(r.paused_seconds || 0),
        Number(r.actual_seconds || 0),
        String(r.remarks || ''),
        String(r.created_at || new Date().toISOString()),
        String(r.updated_at || new Date().toISOString())
      );
    }
    counts.study_sessions = (tables.study_sessions || []).length;

    const insertRemark = db.prepare(
      `INSERT INTO daily_remarks (study_date, general_observations, reduced_productivity_reasons, distractions, personal_reflections, areas_for_improvement, important_events, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of (tables.daily_remarks || []) as Array<Record<string, unknown>>) {
      insertRemark.run(
        String(r.study_date),
        String(r.general_observations || ''),
        String(r.reduced_productivity_reasons || ''),
        String(r.distractions || ''),
        String(r.personal_reflections || ''),
        String(r.areas_for_improvement || ''),
        String(r.important_events || ''),
        String(r.updated_at || new Date().toISOString())
      );
    }
    counts.daily_remarks = (tables.daily_remarks || []).length;

    const insertTask = db.prepare(
      `INSERT INTO daily_tasks (id, subject_id, chapter, category, description, planned_date, status, completed_date, remarks, carried_from_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of (tables.daily_tasks || []) as Array<Record<string, unknown>>) {
      insertTask.run(
        r.id,
        Number(r.subject_id),
        String(r.chapter || ''),
        String(r.category || 'Other academic activities'),
        String(r.description || ''),
        String(r.planned_date),
        String(r.status || 'Not Started'),
        r.completed_date ? String(r.completed_date) : null,
        String(r.remarks || ''),
        r.carried_from_date ? String(r.carried_from_date) : null,
        String(r.created_at || new Date().toISOString()),
        String(r.updated_at || new Date().toISOString())
      );
    }
    counts.daily_tasks = (tables.daily_tasks || []).length;

    const insertJournal = db.prepare(
      `INSERT INTO learning_journal (id, entry_date, subject_id, topics_covered, key_learnings, achievements, challenges_faced, tomorrows_priorities, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of (tables.learning_journal || []) as Array<Record<string, unknown>>) {
      insertJournal.run(
        r.id,
        String(r.entry_date),
        r.subject_id !== null && r.subject_id !== undefined ? Number(r.subject_id) : null,
        String(r.topics_covered || ''),
        String(r.key_learnings || ''),
        String(r.achievements || ''),
        String(r.challenges_faced || ''),
        String(r.tomorrows_priorities || ''),
        String(r.created_at || new Date().toISOString()),
        String(r.updated_at || new Date().toISOString())
      );
    }
    counts.learning_journal = (tables.learning_journal || []).length;

    const insertTarget = db.prepare(
      'INSERT INTO study_targets (id, effective_from, daily_target_hours, weekly_target_hours, min_productive_hours, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const r of (tables.study_targets || []) as Array<Record<string, unknown>>) {
      insertTarget.run(
        r.id,
        String(r.effective_from),
        Number(r.daily_target_hours || 14),
        Number(r.weekly_target_hours || 98),
        Number(r.min_productive_hours || 8),
        String(r.created_at || new Date().toISOString())
      );
    }

    const insertSetting = db.prepare(
      'INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)'
    );
    for (const r of (tables.app_settings || []) as Array<Record<string, unknown>>) {
      insertSetting.run(
        String(r.key),
        String(r.value),
        String(r.updated_at || new Date().toISOString())
      );
    }
  });

  tx();
  recomputeAllDailySummaries();
  return { restored_tables: counts };
}

export async function createSqliteBackupBuffer(): Promise<{ buffer: Buffer; filename: string }> {
  const db = getDb();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `ca_final_database_${stamp}.db`;
  const tempPath = path.join(DATA_DIR, `.tmp_backup_${Date.now()}.db`);

  await db.backup(tempPath);
  const buffer = fs.readFileSync(tempPath);
  fs.unlinkSync(tempPath);
  recordBackupHistory('sqlite', filename, buffer.length);
  return { buffer, filename };
}

export function restoreSqliteBackupBuffer(buffer: Buffer): void {
  const sqliteMagic = Buffer.from('SQLite format 3\0', 'utf8');
  if (!buffer || buffer.length < 100 || !buffer.subarray(0, 16).equals(sqliteMagic)) {
    throw new Error('Uploaded file is not a valid SQLite database (.db) file.');
  }

  const tempPath = path.join(DATA_DIR, `.tmp_restore_${Date.now()}.db`);
  fs.writeFileSync(tempPath, buffer);

  try {
    // Validate schema integrity on temporary copy before touching live DB
    const testDb = new Database(tempPath, { readonly: true });
    const tableRows = testDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    testDb.close();
    const tableNames = new Set(tableRows.map((r) => r.name));
    const required = ['subjects', 'study_sessions', 'daily_tasks', 'learning_journal', 'app_settings'];
    for (const reqTable of required) {
      if (!tableNames.has(reqTable)) {
        throw new Error(`Backup database is missing required table: ${reqTable}`);
      }
    }

    closeDb();
    // Clean WAL/SHM sidecars if present before replacing
    const walPath = `${DB_PATH}-wal`;
    const shmPath = `${DB_PATH}-shm`;
    if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
    if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);
    fs.copyFileSync(tempPath, DB_PATH);
    fs.unlinkSync(tempPath);

    // Re-open & verify schema/summaries
    getDb();
    recomputeAllDailySummaries();
  } catch (err) {
    if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    throw err;
  }
}
