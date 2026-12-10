import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  ActiveTimerState,
  AnalyticsPayload,
  AppSettings,
  BackupHistoryItem,
  CalendarDayCell,
  CalendarYearResponse,
  DailyRemarksRecord,
  DailySummaryRecord,
  DailyTask,
  DayDetailPayload,
  HeatmapThresholds,
  LearningJournalEntry,
  StreakMetrics,
  StudySession,
  SubjectWithProgress,
} from '../src/shared/types.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_PATH = path.join(DATA_DIR, 'ca_final_tracker.db');

export const DEFAULT_ACTIVITY_CATEGORIES = [
  'Recorded Lecture',
  'Self-study',
  'Revision',
  'Question Practice',
  'Mock Test',
  'Other',
];

export const DEFAULT_SETTINGS: AppSettings = {
  daily_target_hours: 14,
  weekly_target_hours: 98,
  min_productive_hours: 8,
  activity_categories: DEFAULT_ACTIVITY_CATEGORIES,
  heatmap_thresholds: {
    low_max: 4,
    moderate_max: 8,
    high_max: 12,
    very_high_max: 14,
  },
  date_format: 'DD MMM YYYY',
  time_format: '12h',
  week_start_day: 'Monday',
  theme: 'light',
  timer_sound_enabled: true,
  timer_hourly_reminder: true,
};

const DEFAULT_SUBJECTS = [
  { code: 'FR', name: 'Financial Reporting', color: '#1D4ED8', order: 1 },
  { code: 'AFM', name: 'Advanced Financial Management', color: '#0F766E', order: 2 },
  { code: 'Audit', name: 'Advanced Auditing, Assurance and Professional Ethics', color: '#7C3AED', order: 3 },
  { code: 'DT', name: 'Direct Tax Laws', color: '#B45309', order: 4 },
  { code: 'IDT', name: 'Indirect Tax Laws', color: '#BE123C', order: 5 },
  { code: 'IBS', name: 'Integrated Business Solutions', color: '#334155', order: 6 },
];

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!dbInstance) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    dbInstance = new Database(DB_PATH);
    dbInstance.pragma('journal_mode = WAL');
    dbInstance.pragma('foreign_keys = ON');
    initializeSchema(dbInstance);
  }
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function initializeSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#1D4ED8',
      display_order INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      chapters_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subject_progress (
      subject_id INTEGER PRIMARY KEY,
      planned_lecture_hours REAL NOT NULL DEFAULT 0,
      completed_lecture_hours_manual REAL NOT NULL DEFAULT 0,
      planned_self_study_hours REAL NOT NULL DEFAULT 0,
      planned_revision_hours REAL NOT NULL DEFAULT 0,
      target_completion_date TEXT,
      total_chapters INTEGER NOT NULL DEFAULT 0,
      completed_chapters INTEGER NOT NULL DEFAULT 0,
      prep_status TEXT NOT NULL DEFAULT 'Not Started',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS study_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      study_date TEXT NOT NULL,
      subject_id INTEGER NOT NULL,
      chapter TEXT NOT NULL DEFAULT '',
      activity_type TEXT NOT NULL DEFAULT 'Self-study',
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      paused_seconds INTEGER NOT NULL DEFAULT 0,
      actual_seconds INTEGER NOT NULL,
      remarks TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_date ON study_sessions(study_date);
    CREATE INDEX IF NOT EXISTS idx_sessions_subject ON study_sessions(subject_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_start_end ON study_sessions(start_time, end_time);

    CREATE TABLE IF NOT EXISTS active_timer (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      subject_id INTEGER NOT NULL,
      chapter TEXT NOT NULL DEFAULT '',
      activity_type TEXT NOT NULL DEFAULT 'Self-study',
      remarks TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('running', 'paused')),
      paused_at TEXT,
      accumulated_paused_seconds INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS daily_summaries (
      study_date TEXT PRIMARY KEY,
      target_hours REAL NOT NULL DEFAULT 14,
      actual_seconds INTEGER NOT NULL DEFAULT 0,
      achievement_pct REAL NOT NULL DEFAULT 0,
      session_count INTEGER NOT NULL DEFAULT 0,
      is_productive INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'No Study',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS daily_remarks (
      study_date TEXT PRIMARY KEY,
      general_observations TEXT NOT NULL DEFAULT '',
      reduced_productivity_reasons TEXT NOT NULL DEFAULT '',
      distractions TEXT NOT NULL DEFAULT '',
      personal_reflections TEXT NOT NULL DEFAULT '',
      areas_for_improvement TEXT NOT NULL DEFAULT '',
      important_events TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS daily_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER NOT NULL,
      chapter TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      planned_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Not Started' CHECK (status IN ('Not Started', 'In Progress', 'Completed')),
      completed_date TEXT,
      remarks TEXT NOT NULL DEFAULT '',
      carried_from_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_planned ON daily_tasks(planned_date);
    CREATE INDEX IF NOT EXISTS idx_tasks_status ON daily_tasks(status);

    CREATE TABLE IF NOT EXISTS learning_journal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_date TEXT NOT NULL,
      subject_id INTEGER,
      topics_covered TEXT NOT NULL DEFAULT '',
      key_learnings TEXT NOT NULL DEFAULT '',
      achievements TEXT NOT NULL DEFAULT '',
      challenges_faced TEXT NOT NULL DEFAULT '',
      tomorrows_priorities TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_journal_date ON learning_journal(entry_date);

    CREATE TABLE IF NOT EXISTS study_targets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      effective_from TEXT NOT NULL,
      daily_target_hours REAL NOT NULL DEFAULT 14,
      weekly_target_hours REAL NOT NULL DEFAULT 98,
      min_productive_hours REAL NOT NULL DEFAULT 8,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backup_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      backup_type TEXT NOT NULL,
      filename TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Seed default 6 CA Final subjects ONLY if subjects table is empty
  const subjectCount = (db.prepare('SELECT COUNT(*) as c FROM subjects').get() as { c: number }).c;
  if (subjectCount === 0) {
    const insertSub = db.prepare(
      'INSERT INTO subjects (code, name, color, display_order, is_active, chapters_json) VALUES (?, ?, ?, ?, 1, ?)'
    );
    const insertProg = db.prepare(
      'INSERT INTO subject_progress (subject_id) VALUES (?)'
    );
    const tx = db.transaction(() => {
      for (const s of DEFAULT_SUBJECTS) {
        const res = insertSub.run(s.code, s.name, s.color, s.order, '[]');
        insertProg.run(res.lastInsertRowid);
      }
    });
    tx();
  }

  // Seed default app_settings if missing
  const upsertSetting = db.prepare(
    'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)'
  );
  const settingTx = db.transaction(() => {
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      upsertSetting.run(k, JSON.stringify(v));
    }
  });
  settingTx();

  // Seed initial study_targets record if empty
  const targetCount = (db.prepare('SELECT COUNT(*) as c FROM study_targets').get() as { c: number }).c;
  if (targetCount === 0) {
    db.prepare(
      'INSERT INTO study_targets (effective_from, daily_target_hours, weekly_target_hours, min_productive_hours) VALUES (?, ?, ?, ?)'
    ).run(formatDateUTC(new Date()), 14, 98, 8);
  }
}

export function formatDateUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalDateStr(date: Date, tzOffsetMinutes = 0): string {
  // tzOffsetMinutes follows Date.prototype.getTimezoneOffset() (UTC - local, e.g. IST = -330)
  const shifted = new Date(date.getTime() - tzOffsetMinutes * 60_000);
  return formatDateUTC(shifted);
}

export function getDayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dt.getUTCDay()];
}

export function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return formatDateUTC(dt);
}

export function getSettings(): AppSettings {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    try {
      merged[row.key] = JSON.parse(row.value);
    } catch {
      merged[row.key] = row.value;
    }
  }
  return merged as unknown as AppSettings;
}

export function updateSettings(partial: Partial<AppSettings>): AppSettings {
  const db = getDb();
  const current = getSettings();
  const next: AppSettings = {
    ...current,
    ...partial,
    heatmap_thresholds: {
      ...current.heatmap_thresholds,
      ...(partial.heatmap_thresholds || {}),
    },
  };

  const stmt = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  const tx = db.transaction(() => {
    for (const [k, v] of Object.entries(next)) {
      stmt.run(k, JSON.stringify(v));
    }
    if (
      partial.daily_target_hours !== undefined ||
      partial.weekly_target_hours !== undefined ||
      partial.min_productive_hours !== undefined
    ) {
      db.prepare(
        'INSERT INTO study_targets (effective_from, daily_target_hours, weekly_target_hours, min_productive_hours) VALUES (?, ?, ?, ?)'
      ).run(formatDateUTC(new Date()), next.daily_target_hours, next.weekly_target_hours, next.min_productive_hours);
    }
  });
  tx();

  if (partial.daily_target_hours !== undefined || partial.min_productive_hours !== undefined) {
    recomputeAllDailySummaries();
  }
  return next;
}

export function computeDailyStatus(
  actualHours: number,
  targetHours: number,
  minProductiveHours: number
): DailySummaryRecord['status'] {
  if (actualHours <= 0) return 'No Study';
  if (actualHours > targetHours) return 'Target Exceeded';
  if (actualHours >= targetHours) return 'Target Achieved';
  if (actualHours >= minProductiveHours) return 'Productive';
  return 'Below Target';
}

export function recomputeDailySummary(studyDate: string): void {
  const db = getDb();
  const settings = getSettings();
  const agg = db
    .prepare(
      'SELECT COUNT(*) as session_count, COALESCE(SUM(actual_seconds), 0) as actual_seconds FROM study_sessions WHERE study_date = ?'
    )
    .get(studyDate) as { session_count: number; actual_seconds: number };

  if (agg.session_count === 0) {
    db.prepare('DELETE FROM daily_summaries WHERE study_date = ?').run(studyDate);
    return;
  }

  const targetHours = settings.daily_target_hours;
  const actualHours = agg.actual_seconds / 3600;
  const achievementPct = targetHours > 0 ? Number(((actualHours / targetHours) * 100).toFixed(2)) : 0;
  const isProductive = actualHours >= settings.min_productive_hours ? 1 : 0;
  const status = computeDailyStatus(actualHours, targetHours, settings.min_productive_hours);

  db.prepare(
    `INSERT INTO daily_summaries (study_date, target_hours, actual_seconds, achievement_pct, session_count, is_productive, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(study_date) DO UPDATE SET
       target_hours = excluded.target_hours,
       actual_seconds = excluded.actual_seconds,
       achievement_pct = excluded.achievement_pct,
       session_count = excluded.session_count,
       is_productive = excluded.is_productive,
       status = excluded.status,
       updated_at = datetime('now')`
  ).run(studyDate, targetHours, agg.actual_seconds, achievementPct, agg.session_count, isProductive, status);
}

export function recomputeAllDailySummaries(): void {
  const db = getDb();
  const dates = db
    .prepare(
      `SELECT DISTINCT study_date FROM study_sessions
       UNION
       SELECT DISTINCT study_date FROM daily_summaries`
    )
    .all() as Array<{ study_date: string }>;
  const tx = db.transaction(() => {
    for (const row of dates) {
      recomputeDailySummary(row.study_date);
    }
  });
  tx();
}

export function hasOverlappingSession(
  startIso: string,
  endIso: string,
  excludeSessionId?: number
): StudySession | null {
  const db = getDb();
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return null;

  const rows = db
    .prepare(
      `SELECT s.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
       FROM study_sessions s
       JOIN subjects sub ON sub.id = s.subject_id
       ${excludeSessionId ? 'WHERE s.id != ?' : ''}`
    )
    .all(...(excludeSessionId ? [excludeSessionId] : [])) as StudySession[];

  for (const r of rows) {
    const rStart = new Date(r.start_time).getTime();
    const rEnd = new Date(r.end_time).getTime();
    // Strict overlap check (touching endpoints allowed)
    if (startMs < rEnd && endMs > rStart) {
      return r;
    }
  }
  return null;
}

export interface SplitSegment {
  study_date: string;
  start_time: string;
  end_time: string;
  paused_seconds: number;
  actual_seconds: number;
}

/**
 * Splits a study session across local midnight boundaries so each calendar date
 * gets its exact duration and proportional paused duration.
 */
export function splitSessionAcrossMidnight(
  startIso: string,
  endIso: string,
  totalPausedSeconds: number,
  tzOffsetMinutes = 0
): SplitSegment[] {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  const totalElapsedSec = Math.max(0, Math.round((endMs - startMs) / 1000));
  const safePausedSec = Math.min(Math.max(0, Math.round(totalPausedSeconds)), Math.max(0, totalElapsedSec - 1));
  const totalActualSec = Math.max(1, totalElapsedSec - safePausedSec);

  if (totalElapsedSec <= 0) {
    return [];
  }

  const rawRanges: Array<{ study_date: string; segStartMs: number; segEndMs: number; rawSec: number }> = [];
  let cursorMs = startMs;

  while (cursorMs < endMs) {
    const localDate = getLocalDateStr(new Date(cursorMs), tzOffsetMinutes);
    const [y, m, d] = localDate.split('-').map(Number);
    // Local midnight of the NEXT day in UTC ms:
    const nextMidnightUtcMs = Date.UTC(y, m - 1, d + 1, 0, 0, 0, 0) + tzOffsetMinutes * 60_000;
    const segEndMs = Math.min(endMs, nextMidnightUtcMs);
    const rawSec = Math.max(1, Math.round((segEndMs - cursorMs) / 1000));
    rawRanges.push({
      study_date: localDate,
      segStartMs: cursorMs,
      segEndMs,
      rawSec,
    });
    if (segEndMs <= cursorMs) break;
    cursorMs = segEndMs;
  }

  if (rawRanges.length === 1) {
    return [
      {
        study_date: rawRanges[0].study_date,
        start_time: new Date(rawRanges[0].segStartMs).toISOString(),
        end_time: new Date(rawRanges[0].segEndMs).toISOString(),
        paused_seconds: safePausedSec,
        actual_seconds: totalActualSec,
      },
    ];
  }

  const sumRaw = rawRanges.reduce((acc, r) => acc + r.rawSec, 0);
  let remainingPaused = safePausedSec;
  let remainingActual = totalActualSec;

  return rawRanges.map((r, idx) => {
    const isLast = idx === rawRanges.length - 1;
    const paused = isLast ? remainingPaused : Math.round((r.rawSec / sumRaw) * safePausedSec);
    const actual = isLast ? Math.max(1, remainingActual) : Math.max(1, Math.round((r.rawSec / sumRaw) * totalActualSec));
    remainingPaused = Math.max(0, remainingPaused - paused);
    remainingActual = Math.max(0, remainingActual - actual);
    return {
      study_date: r.study_date,
      start_time: new Date(r.segStartMs).toISOString(),
      end_time: new Date(r.segEndMs).toISOString(),
      paused_seconds: paused,
      actual_seconds: actual,
    };
  });
}

export function getActiveTimer(): ActiveTimerState | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT t.*, s.code as subject_code, s.name as subject_name
       FROM active_timer t
       JOIN subjects s ON s.id = t.subject_id
       WHERE t.id = 1`
    )
    .get() as
    | {
        subject_id: number;
        subject_code: string;
        subject_name: string;
        chapter: string;
        activity_type: string;
        remarks: string;
        started_at: string;
        status: 'running' | 'paused';
        paused_at: string | null;
        accumulated_paused_seconds: number;
      }
    | undefined;

  if (!row) return null;
  return {
    active: true,
    subject_id: row.subject_id,
    subject_code: row.subject_code,
    subject_name: row.subject_name,
    chapter: row.chapter,
    activity_type: row.activity_type,
    remarks: row.remarks,
    started_at: row.started_at,
    status: row.status,
    paused_at: row.paused_at,
    accumulated_paused_seconds: row.accumulated_paused_seconds,
    server_now: new Date().toISOString(),
  };
}

export function getSubjectsWithProgress(todayDate: string): SubjectWithProgress[] {
  const db = getDb();
  const weekStart = addDays(todayDate, -6);

  const rows = db
    .prepare(
      `SELECT s.id, s.code, s.name, s.color, s.display_order, s.is_active, s.chapters_json,
              p.planned_lecture_hours, p.completed_lecture_hours_manual,
              p.planned_self_study_hours, p.planned_revision_hours,
              p.target_completion_date, p.total_chapters, p.completed_chapters, p.prep_status
       FROM subjects s
       LEFT JOIN subject_progress p ON p.subject_id = s.id
       ORDER BY s.display_order ASC, s.id ASC`
    )
    .all() as Array<{
    id: number;
    code: string;
    name: string;
    color: string;
    display_order: number;
    is_active: number;
    chapters_json: string;
    planned_lecture_hours: number | null;
    completed_lecture_hours_manual: number | null;
    planned_self_study_hours: number | null;
    planned_revision_hours: number | null;
    target_completion_date: string | null;
    total_chapters: number | null;
    completed_chapters: number | null;
    prep_status: string | null;
  }>;

  const sessionAggs = db
    .prepare(
      `SELECT subject_id,
              activity_type,
              SUM(actual_seconds) as total_sec,
              SUM(CASE WHEN study_date = ? THEN actual_seconds ELSE 0 END) as today_sec,
              SUM(CASE WHEN study_date >= ? AND study_date <= ? THEN actual_seconds ELSE 0 END) as week_sec
       FROM study_sessions
       GROUP BY subject_id, activity_type`
    )
    .all(todayDate, weekStart, todayDate) as Array<{
    subject_id: number;
    activity_type: string;
    total_sec: number;
    today_sec: number;
    week_sec: number;
  }>;

  const bySub = new Map<
    number,
    {
      lecture: number;
      selfStudy: number;
      revision: number;
      question: number;
      mock: number;
      other: number;
      today: number;
      week: number;
    }
  >();

  let grandTotalHours = 0;
  for (const a of sessionAggs) {
    const cur = bySub.get(a.subject_id) || {
      lecture: 0,
      selfStudy: 0,
      revision: 0,
      question: 0,
      mock: 0,
      other: 0,
      today: 0,
      week: 0,
    };
    const hrs = a.total_sec / 3600;
    grandTotalHours += hrs;
    cur.today += a.today_sec / 3600;
    cur.week += a.week_sec / 3600;

    const lower = a.activity_type.toLowerCase();
    if (lower.includes('lecture')) cur.lecture += hrs;
    else if (lower.includes('revision')) cur.revision += hrs;
    else if (lower.includes('question') || lower.includes('mcq') || lower.includes('rtp')) cur.question += hrs;
    else if (lower.includes('mock')) cur.mock += hrs;
    else if (lower.includes('self')) cur.selfStudy += hrs;
    else cur.other += hrs;

    bySub.set(a.subject_id, cur);
  }

  const avgShare = rows.length > 0 ? 100 / rows.length : 0;

  return rows.map((r) => {
    const a = bySub.get(r.id) || {
      lecture: 0,
      selfStudy: 0,
      revision: 0,
      question: 0,
      mock: 0,
      other: 0,
      today: 0,
      week: 0,
    };
    let chapters: string[] = [];
    try {
      const parsed = JSON.parse(r.chapters_json || '[]');
      if (Array.isArray(parsed)) chapters = parsed.map(String);
    } catch {
      chapters = [];
    }

    const plannedLecture = r.planned_lecture_hours ?? 0;
    const completedLectureManual = r.completed_lecture_hours_manual ?? 0;
    const plannedSelf = r.planned_self_study_hours ?? 0;
    const plannedRev = r.planned_revision_hours ?? 0;
    const totalChapters = r.total_chapters ?? 0;
    const completedChapters = r.completed_chapters ?? 0;

    const totalActual = a.lecture + a.selfStudy + a.revision + a.question + a.mock + a.other;
    const completedLectureTotal = completedLectureManual + a.lecture;
    const remainingLecture = Math.max(0, plannedLecture - completedLectureTotal);
    const lecturePct = plannedLecture > 0 ? Math.min(100, (completedLectureTotal / plannedLecture) * 100) : 0;
    const chapterPct = totalChapters > 0 ? Math.min(100, (completedChapters / totalChapters) * 100) : 0;
    const plannedTotal = plannedLecture + plannedSelf + plannedRev;
    const overallPct =
      plannedTotal > 0
        ? Math.min(100, ((completedLectureManual + totalActual) / plannedTotal) * 100)
        : chapterPct;
    const share = grandTotalHours > 0 ? (totalActual / grandTotalHours) * 100 : 0;
    const needsAttention = grandTotalHours >= 6 && share < avgShare * 0.5 && r.prep_status !== 'Completed';

    return {
      id: r.id,
      code: r.code,
      name: r.name,
      color: r.color,
      display_order: r.display_order,
      is_active: r.is_active,
      chapters,
      planned_lecture_hours: plannedLecture,
      completed_lecture_hours_manual: completedLectureManual,
      planned_self_study_hours: plannedSelf,
      planned_revision_hours: plannedRev,
      target_completion_date: r.target_completion_date,
      total_chapters: totalChapters,
      completed_chapters: completedChapters,
      prep_status: (r.prep_status as SubjectWithProgress['prep_status']) || 'Not Started',
      logged_lecture_hours: Number(a.lecture.toFixed(2)),
      logged_self_study_hours: Number((a.selfStudy + a.question + a.mock).toFixed(2)),
      logged_revision_hours: Number(a.revision.toFixed(2)),
      logged_question_hours: Number(a.question.toFixed(2)),
      logged_mock_hours: Number(a.mock.toFixed(2)),
      logged_other_hours: Number(a.other.toFixed(2)),
      total_actual_hours: Number(totalActual.toFixed(2)),
      completed_lecture_hours_total: Number(completedLectureTotal.toFixed(2)),
      remaining_lecture_hours: Number(remainingLecture.toFixed(2)),
      lecture_completion_pct: Number(lecturePct.toFixed(1)),
      chapter_completion_pct: Number(chapterPct.toFixed(1)),
      planned_total_hours: Number(plannedTotal.toFixed(2)),
      overall_completion_pct: Number(overallPct.toFixed(1)),
      today_hours: Number(a.today.toFixed(2)),
      week_hours: Number(a.week.toFixed(2)),
      share_of_total_pct: Number(share.toFixed(1)),
      needs_attention: needsAttention,
    };
  });
}

export function getStreaks(todayDate: string): StreakMetrics {
  const db = getDb();
  const settings = getSettings();
  const minProdSec = settings.min_productive_hours * 3600;
  const targetSec = settings.daily_target_hours * 3600;

  const rows = db
    .prepare('SELECT study_date, actual_seconds, target_hours FROM daily_summaries ORDER BY study_date ASC')
    .all() as Array<{ study_date: string; actual_seconds: number; target_hours: number }>;

  const productiveDates = new Set<string>();
  let targetAchieved = 0;
  let targetExceeded = 0;
  let totalStudyDays = 0;

  const currentMonthPrefix = todayDate.slice(0, 7);
  let monthProductiveDays = 0;

  for (const r of rows) {
    if (r.actual_seconds > 0) totalStudyDays++;
    const dayTargetSec = (r.target_hours || settings.daily_target_hours) * 3600;
    if (r.actual_seconds >= minProdSec) {
      productiveDates.add(r.study_date);
      if (r.study_date.startsWith(currentMonthPrefix)) {
        monthProductiveDays++;
      }
    }
    if (r.actual_seconds >= dayTargetSec || r.actual_seconds >= targetSec) {
      targetAchieved++;
    }
    if (r.actual_seconds > dayTargetSec) {
      targetExceeded++;
    }
  }

  // Longest consecutive streak across all productive dates
  const sortedDates = Array.from(productiveDates).sort();
  let longest = 0;
  let running = 0;
  for (let i = 0; i < sortedDates.length; i++) {
    if (i === 0) {
      running = 1;
    } else {
      const prevExpected = addDays(sortedDates[i], -1);
      if (sortedDates[i - 1] === prevExpected) {
        running++;
      } else {
        running = 1;
      }
    }
    if (running > longest) longest = running;
  }

  // Current consecutive streak: count backwards from todayDate (or yesterday if today hasn't reached threshold yet)
  let current = 0;
  let cursor = todayDate;
  if (!productiveDates.has(cursor)) {
    const yesterday = addDays(todayDate, -1);
    if (productiveDates.has(yesterday)) {
      cursor = yesterday;
    }
  }
  while (productiveDates.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }

  const dayOfMonth = Math.max(1, Number(todayDate.slice(8, 10)));
  const monthlyConsistencyPct = Number(Math.min(100, (monthProductiveDays / dayOfMonth) * 100).toFixed(1));

  return {
    current_streak: current,
    longest_streak: longest,
    total_productive_days: productiveDates.size,
    monthly_consistency_pct: monthlyConsistencyPct,
    target_achieved_days: targetAchieved,
    target_exceeded_days: targetExceeded,
    total_study_days: totalStudyDays,
  };
}

export function getIntensityLevel(hours: number, thresholds: HeatmapThresholds): 0 | 1 | 2 | 3 | 4 | 5 {
  if (hours <= 0) return 0;
  if (hours < thresholds.low_max) return 1;
  if (hours < thresholds.moderate_max) return 2;
  if (hours < thresholds.high_max) return 3;
  if (hours < thresholds.very_high_max) return 4;
  return 5;
}

export function getCalendarYear(year: number, todayDate: string): CalendarYearResponse {
  const db = getDb();
  const settings = getSettings();
  const startDate = `${year}-01-01`;
  const endDate = `${year}-12-31`;

  const summaries = db
    .prepare('SELECT study_date, actual_seconds, session_count, target_hours, is_productive FROM daily_summaries WHERE study_date >= ? AND study_date <= ?')
    .all(startDate, endDate) as Array<{
    study_date: string;
    actual_seconds: number;
    session_count: number;
    target_hours: number;
    is_productive: number;
  }>;
  const sumMap = new Map(summaries.map((s) => [s.study_date, s]));

  const remarksDates = new Set(
    (
      db
        .prepare('SELECT study_date FROM daily_remarks WHERE study_date >= ? AND study_date <= ?')
        .all(startDate, endDate) as Array<{ study_date: string }>
    ).map((r) => r.study_date)
  );

  const journalDates = new Set(
    (
      db
        .prepare('SELECT DISTINCT entry_date FROM learning_journal WHERE entry_date >= ? AND entry_date <= ?')
        .all(startDate, endDate) as Array<{ entry_date: string }>
    ).map((r) => r.entry_date)
  );

  const taskCompletedCounts = new Map(
    (
      db
        .prepare(
          `SELECT COALESCE(completed_date, planned_date) as dt, COUNT(*) as cnt
           FROM daily_tasks
           WHERE status = 'Completed' AND COALESCE(completed_date, planned_date) >= ? AND COALESCE(completed_date, planned_date) <= ?
           GROUP BY dt`
        )
        .all(startDate, endDate) as Array<{ dt: string; cnt: number }>
    ).map((r) => [r.dt, r.cnt])
  );

  const days: CalendarDayCell[] = [];
  let cursor = startDate;
  while (cursor <= endDate) {
    const s = sumMap.get(cursor);
    const hrs = s ? Number((s.actual_seconds / 3600).toFixed(2)) : 0;
    days.push({
      date: cursor,
      hours: hrs,
      sessions: s ? s.session_count : 0,
      target_hours: s ? s.target_hours : settings.daily_target_hours,
      intensity: getIntensityLevel(hrs, settings.heatmap_thresholds),
      is_productive: s ? s.is_productive === 1 : false,
      has_remarks: remarksDates.has(cursor),
      has_journal: journalDates.has(cursor),
      tasks_completed: taskCompletedCounts.get(cursor) || 0,
    });
    cursor = addDays(cursor, 1);
  }

  return {
    year,
    days,
    streaks: getStreaks(todayDate),
    thresholds: settings.heatmap_thresholds,
  };
}

export function getDailyHistory(filters?: {
  from?: string;
  to?: string;
  search?: string;
  subjectId?: number;
}): DailySummaryRecord[] {
  const db = getDb();
  const settings = getSettings();

  // Gather all dates that have sessions, summaries, or remarks
  const dateRows = db
    .prepare(
      `SELECT DISTINCT study_date FROM (
         SELECT study_date FROM study_sessions
         UNION
         SELECT study_date FROM daily_summaries
         UNION
         SELECT study_date FROM daily_remarks
       )
       ORDER BY study_date DESC`
    )
    .all() as Array<{ study_date: string }>;

  const summaries = db.prepare('SELECT * FROM daily_summaries').all() as Array<{
    study_date: string;
    target_hours: number;
    actual_seconds: number;
    achievement_pct: number;
    session_count: number;
    is_productive: number;
    status: DailySummaryRecord['status'];
  }>;
  const sumMap = new Map(summaries.map((s) => [s.study_date, s]));

  const remarks = db.prepare('SELECT * FROM daily_remarks').all() as DailyRemarksRecord[];
  const remarkMap = new Map(remarks.map((r) => [r.study_date, r]));

  const subAggs = db
    .prepare(
      `SELECT s.study_date, s.subject_id, sub.code as subject_code, sub.name as subject_name, sub.color,
              SUM(s.actual_seconds) as sec
       FROM study_sessions s
       JOIN subjects sub ON sub.id = s.subject_id
       GROUP BY s.study_date, s.subject_id`
    )
    .all() as Array<{
    study_date: string;
    subject_id: number;
    subject_code: string;
    subject_name: string;
    color: string;
    sec: number;
  }>;

  const subByDate = new Map<string, DailySummaryRecord['subject_distribution']>();
  for (const row of subAggs) {
    const arr = subByDate.get(row.study_date) || [];
    arr.push({
      subject_id: row.subject_id,
      subject_code: row.subject_code,
      subject_name: row.subject_name,
      color: row.color,
      hours: Number((row.sec / 3600).toFixed(2)),
    });
    subByDate.set(row.study_date, arr);
  }

  let results: DailySummaryRecord[] = dateRows.map(({ study_date }) => {
    const s = sumMap.get(study_date);
    const target = s ? s.target_hours : settings.daily_target_hours;
    const actualSec = s ? s.actual_seconds : 0;
    const actualHours = Number((actualSec / 3600).toFixed(2));
    const remaining = Number(Math.max(0, target - actualHours).toFixed(2));
    const pct = target > 0 ? Number(((actualHours / target) * 100).toFixed(1)) : 0;
    const isProd = actualHours >= settings.min_productive_hours;

    return {
      study_date,
      day_of_week: getDayOfWeek(study_date),
      target_hours: target,
      actual_seconds: actualSec,
      actual_hours: actualHours,
      remaining_hours: remaining,
      achievement_pct: pct,
      session_count: s ? s.session_count : 0,
      is_productive: isProd,
      status: computeDailyStatus(actualHours, target, settings.min_productive_hours),
      subject_distribution: subByDate.get(study_date) || [],
      remarks: remarkMap.get(study_date) || null,
    };
  });

  if (filters?.from) {
    results = results.filter((r) => r.study_date >= filters.from!);
  }
  if (filters?.to) {
    results = results.filter((r) => r.study_date <= filters.to!);
  }
  if (filters?.subjectId) {
    results = results.filter((r) =>
      r.subject_distribution.some((sd) => sd.subject_id === filters.subjectId)
    );
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    results = results.filter((r) => {
      if (r.study_date.includes(q) || r.day_of_week.toLowerCase().includes(q) || r.status.toLowerCase().includes(q)) {
        return true;
      }
      if (r.subject_distribution.some((sd) => sd.subject_code.toLowerCase().includes(q) || sd.subject_name.toLowerCase().includes(q))) {
        return true;
      }
      if (r.remarks) {
        const text = [
          r.remarks.general_observations,
          r.remarks.reduced_productivity_reasons,
          r.remarks.distractions,
          r.remarks.personal_reflections,
          r.remarks.areas_for_improvement,
          r.remarks.important_events,
        ]
          .join(' ')
          .toLowerCase();
        if (text.includes(q)) return true;
      }
      return false;
    });
  }

  return results;
}

export function getDayDetail(dateStr: string): DayDetailPayload {
  const db = getDb();
  const settings = getSettings();
  const history = getDailyHistory({ from: dateStr, to: dateStr });
  const summary: DailySummaryRecord = history[0] || {
    study_date: dateStr,
    day_of_week: getDayOfWeek(dateStr),
    target_hours: settings.daily_target_hours,
    actual_seconds: 0,
    actual_hours: 0,
    remaining_hours: settings.daily_target_hours,
    achievement_pct: 0,
    session_count: 0,
    is_productive: false,
    status: 'No Study',
    subject_distribution: [],
    remarks: null,
  };

  const sessions = db
    .prepare(
      `SELECT s.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
       FROM study_sessions s
       JOIN subjects sub ON sub.id = s.subject_id
       WHERE s.study_date = ?
       ORDER BY s.start_time ASC`
    )
    .all(dateStr) as StudySession[];

  const remarks =
    (db.prepare('SELECT * FROM daily_remarks WHERE study_date = ?').get(dateStr) as DailyRemarksRecord | undefined) ||
    null;

  const tasks = db
    .prepare(
      `SELECT t.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
       FROM daily_tasks t
       JOIN subjects sub ON sub.id = t.subject_id
       WHERE t.planned_date = ? OR t.completed_date = ?
       ORDER BY t.id DESC`
    )
    .all(dateStr, dateStr) as DailyTask[];

  const journal = db
    .prepare(
      `SELECT j.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
       FROM learning_journal j
       LEFT JOIN subjects sub ON sub.id = j.subject_id
       WHERE j.entry_date = ?
       ORDER BY j.id DESC`
    )
    .all(dateStr) as LearningJournalEntry[];

  return { date: dateStr, summary, sessions, remarks, tasks, journal };
}

function getWeekStart(dateStr: string, weekStartDay: 'Monday' | 'Sunday'): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0 = Sun, 1 = Mon ...
  const diff = weekStartDay === 'Monday' ? (dow === 0 ? 6 : dow - 1) : dow;
  dt.setUTCDate(dt.getUTCDate() - diff);
  return formatDateUTC(dt);
}

export function getAnalytics(fromDate: string, toDate: string, subjectId?: number | null): AnalyticsPayload {
  const db = getDb();
  const settings = getSettings();

  const whereParts = ['s.study_date >= ?', 's.study_date <= ?'];
  const params: Array<string | number> = [fromDate, toDate];
  if (subjectId) {
    whereParts.push('s.subject_id = ?');
    params.push(subjectId);
  }
  const whereClause = whereParts.join(' AND ');

  const sessions = db
    .prepare(
      `SELECT s.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
       FROM study_sessions s
       JOIN subjects sub ON sub.id = s.subject_id
       WHERE ${whereClause}
       ORDER BY s.study_date ASC, s.start_time ASC`
    )
    .all(...params) as StudySession[];

  const taskWhere = ['planned_date >= ?', 'planned_date <= ?'];
  const taskParams: Array<string | number> = [fromDate, toDate];
  if (subjectId) {
    taskWhere.push('subject_id = ?');
    taskParams.push(subjectId);
  }
  const tasks = db
    .prepare(`SELECT planned_date, status FROM daily_tasks WHERE ${taskWhere.join(' AND ')}`)
    .all(...taskParams) as Array<{ planned_date: string; status: string }>;

  // Daily series across range (limit to sensible window if range huge, else every day)
  const daySecMap = new Map<string, { sec: number; sessions: number }>();
  const hourlySec = new Array<number>(24).fill(0);
  const subDistMap = new Map<number, { code: string; name: string; color: string; sec: number }>();

  for (const s of sessions) {
    const cur = daySecMap.get(s.study_date) || { sec: 0, sessions: 0 };
    cur.sec += s.actual_seconds;
    cur.sessions += 1;
    daySecMap.set(s.study_date, cur);

    const startHr = new Date(s.start_time).getHours();
    if (startHr >= 0 && startHr < 24) {
      hourlySec[startHr] += s.actual_seconds;
    }

    const sd = subDistMap.get(s.subject_id) || {
      code: s.subject_code || '',
      name: s.subject_name || '',
      color: s.subject_color || '#1D4ED8',
      sec: 0,
    };
    sd.sec += s.actual_seconds;
    subDistMap.set(s.subject_id, sd);
  }

  const taskByDate = new Map<string, { total: number; completed: number }>();
  for (const t of tasks) {
    const cur = taskByDate.get(t.planned_date) || { total: 0, completed: 0 };
    cur.total++;
    if (t.status === 'Completed') cur.completed++;
    taskByDate.set(t.planned_date, cur);
  }

  // Generate dates in range (max 90 days for daily chart readability; if larger, use recorded dates)
  const dailySeries: AnalyticsPayload['daily']['series'] = [];
  const rangeStartMs = new Date(`${fromDate}T00:00:00Z`).getTime();
  const rangeEndMs = new Date(`${toDate}T00:00:00Z`).getTime();
  const daySpan = Math.round((rangeEndMs - rangeStartMs) / 86_400_000) + 1;

  if (daySpan <= 92 && daySpan > 0) {
    let cur = fromDate;
    while (cur <= toDate) {
      const ds = daySecMap.get(cur) || { sec: 0, sessions: 0 };
      const td = taskByDate.get(cur) || { total: 0, completed: 0 };
      dailySeries.push({
        date: cur,
        actual_hours: Number((ds.sec / 3600).toFixed(2)),
        target_hours: settings.daily_target_hours,
        sessions: ds.sessions,
        tasks_total: td.total,
        tasks_completed: td.completed,
        task_completion_pct: td.total > 0 ? Number(((td.completed / td.total) * 100).toFixed(1)) : 0,
      });
      cur = addDays(cur, 1);
    }
  } else {
    const allDates = Array.from(new Set([...daySecMap.keys(), ...taskByDate.keys()])).sort();
    for (const cur of allDates) {
      const ds = daySecMap.get(cur) || { sec: 0, sessions: 0 };
      const td = taskByDate.get(cur) || { total: 0, completed: 0 };
      dailySeries.push({
        date: cur,
        actual_hours: Number((ds.sec / 3600).toFixed(2)),
        target_hours: settings.daily_target_hours,
        sessions: ds.sessions,
        tasks_total: td.total,
        tasks_completed: td.completed,
        task_completion_pct: td.total > 0 ? Number(((td.completed / td.total) * 100).toFixed(1)) : 0,
      });
    }
  }

  const totalRangeSec = sessions.reduce((acc, s) => acc + s.actual_seconds, 0);
  const subjectDist = Array.from(subDistMap.entries()).map(([id, v]) => ({
    subject_id: id,
    code: v.code,
    name: v.name,
    color: v.color,
    hours: Number((v.sec / 3600).toFixed(2)),
    pct: totalRangeSec > 0 ? Number(((v.sec / totalRangeSec) * 100).toFixed(1)) : 0,
  }));

  const hourlyDistribution = hourlySec.map((sec, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
    hours: Number((sec / 3600).toFixed(2)),
  }));

  // Weekly Analytics
  const currentWeekStart = getWeekStart(toDate, settings.week_start_day);
  const currentWeekEnd = addDays(currentWeekStart, 6);
  const prevWeekStart = addDays(currentWeekStart, -7);
  const prevWeekEnd = addDays(currentWeekStart, -1);

  const weekMap = new Map<string, { sec: number; daySecs: Map<string, number> }>();
  for (const s of sessions) {
    const ws = getWeekStart(s.study_date, settings.week_start_day);
    const cur = weekMap.get(ws) || { sec: 0, daySecs: new Map() };
    cur.sec += s.actual_seconds;
    cur.daySecs.set(s.study_date, (cur.daySecs.get(s.study_date) || 0) + s.actual_seconds);
    weekMap.set(ws, cur);
  }

  // Pull current week & previous week directly from DB so comparisons always work even if filter is narrow
  const subFilterSql = subjectId ? 'AND s.subject_id = ?' : '';
  const curWeekSessions = db
    .prepare(
      `SELECT s.study_date, s.actual_seconds, sub.code, sub.name, sub.color
       FROM study_sessions s JOIN subjects sub ON sub.id = s.subject_id
       WHERE s.study_date >= ? AND s.study_date <= ? ${subFilterSql}`
    )
    .all(...(subjectId ? [currentWeekStart, currentWeekEnd, subjectId] : [currentWeekStart, currentWeekEnd])) as Array<{
    study_date: string;
    actual_seconds: number;
    code: string;
    name: string;
    color: string;
  }>;

  const prevWeekTotalSec = (
    db
      .prepare(
        `SELECT COALESCE(SUM(actual_seconds), 0) as sec FROM study_sessions s
         WHERE s.study_date >= ? AND s.study_date <= ? ${subFilterSql}`
      )
      .get(...(subjectId ? [prevWeekStart, prevWeekEnd, subjectId] : [prevWeekStart, prevWeekEnd])) as { sec: number }
  ).sec;

  const curWeekDayTotals = new Map<string, number>();
  const curWeekSubMap = new Map<string, { code: string; name: string; color: string; sec: number }>();
  let curWeekTotalSec = 0;
  for (const s of curWeekSessions) {
    curWeekTotalSec += s.actual_seconds;
    curWeekDayTotals.set(s.study_date, (curWeekDayTotals.get(s.study_date) || 0) + s.actual_seconds);
    const sw = curWeekSubMap.get(s.code) || { code: s.code, name: s.name, color: s.color, sec: 0 };
    sw.sec += s.actual_seconds;
    curWeekSubMap.set(s.code, sw);
  }

  let highestDay: { date: string; hours: number } | null = null;
  let lowestDay: { date: string; hours: number } | null = null;
  for (const [dt, sec] of curWeekDayTotals.entries()) {
    const h = Number((sec / 3600).toFixed(2));
    if (!highestDay || h > highestDay.hours) highestDay = { date: dt, hours: h };
    if (!lowestDay || h < lowestDay.hours) lowestDay = { date: dt, hours: h };
  }

  const curWeekHours = Number((curWeekTotalSec / 3600).toFixed(2));
  const prevWeekHours = Number((prevWeekTotalSec / 3600).toFixed(2));
  const weekDeltaPct =
    prevWeekHours > 0 ? Number((((curWeekHours - prevWeekHours) / prevWeekHours) * 100).toFixed(1)) : null;

  const weeklySeries = Array.from(weekMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([ws, data]) => {
      const totalHrs = Number((data.sec / 3600).toFixed(2));
      let prodDays = 0;
      for (const ds of data.daySecs.values()) {
        if (ds / 3600 >= settings.min_productive_hours) prodDays++;
      }
      return {
        week_label: `Wk ${ws.slice(5)}`,
        week_start: ws,
        total_hours: totalHrs,
        avg_daily_hours: Number((totalHrs / 7).toFixed(2)),
        target_hours: settings.weekly_target_hours,
        achievement_pct:
          settings.weekly_target_hours > 0
            ? Number(((totalHrs / settings.weekly_target_hours) * 100).toFixed(1))
            : 0,
        productive_days: prodDays,
      };
    });

  // Monthly Analytics
  const currentMonth = toDate.slice(0, 7);
  const [cmY, cmM] = currentMonth.split('-').map(Number);
  const prevMonthDate = new Date(Date.UTC(cmY, cmM - 2, 1));
  const previousMonth = `${prevMonthDate.getUTCFullYear()}-${String(prevMonthDate.getUTCMonth() + 1).padStart(2, '0')}`;

  const curMonthSessions = db
    .prepare(
      `SELECT s.study_date, s.actual_seconds, sub.code, sub.name, sub.color
       FROM study_sessions s JOIN subjects sub ON sub.id = s.subject_id
       WHERE substr(s.study_date, 1, 7) = ? ${subFilterSql}`
    )
    .all(...(subjectId ? [currentMonth, subjectId] : [currentMonth])) as Array<{
    study_date: string;
    actual_seconds: number;
    code: string;
    name: string;
    color: string;
  }>;

  const prevMonthSec = (
    db
      .prepare(
        `SELECT COALESCE(SUM(actual_seconds), 0) as sec FROM study_sessions s
         WHERE substr(s.study_date, 1, 7) = ? ${subFilterSql}`
      )
      .get(...(subjectId ? [previousMonth, subjectId] : [previousMonth])) as { sec: number }
  ).sec;

  const curMonthDayTotals = new Map<string, number>();
  const curMonthSubMap = new Map<string, { code: string; name: string; color: string; sec: number }>();
  let curMonthSec = 0;
  let longestSessionSec = 0;
  let longestSessionSubject: string | null = null;

  for (const s of curMonthSessions) {
    curMonthSec += s.actual_seconds;
    curMonthDayTotals.set(s.study_date, (curMonthDayTotals.get(s.study_date) || 0) + s.actual_seconds);
    if (s.actual_seconds > longestSessionSec) {
      longestSessionSec = s.actual_seconds;
      longestSessionSubject = s.code;
    }
    const sm = curMonthSubMap.get(s.code) || { code: s.code, name: s.name, color: s.color, sec: 0 };
    sm.sec += s.actual_seconds;
    curMonthSubMap.set(s.code, sm);
  }

  let curMonthProdDays = 0;
  let curMonthTargetDays = 0;
  for (const sec of curMonthDayTotals.values()) {
    const hrs = sec / 3600;
    if (hrs >= settings.min_productive_hours) curMonthProdDays++;
    if (hrs >= settings.daily_target_hours) curMonthTargetDays++;
  }

  const daysElapsedInMonth = Math.max(1, Number(toDate.slice(8, 10)));
  const curMonthHours = Number((curMonthSec / 3600).toFixed(2));
  const prevMonthHours = Number((prevMonthSec / 3600).toFixed(2));
  const monthDeltaPct =
    prevMonthHours > 0 ? Number((((curMonthHours - prevMonthHours) / prevMonthHours) * 100).toFixed(1)) : null;

  // All months present in range
  const monthMap = new Map<string, { sec: number; daySecs: Map<string, number> }>();
  for (const s of sessions) {
    const mKey = s.study_date.slice(0, 7);
    const cur = monthMap.get(mKey) || { sec: 0, daySecs: new Map() };
    cur.sec += s.actual_seconds;
    cur.daySecs.set(s.study_date, (cur.daySecs.get(s.study_date) || 0) + s.actual_seconds);
    monthMap.set(mKey, cur);
  }

  const monthlySeries = Array.from(monthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([mKey, data]) => {
      const [y, m] = mKey.split('-').map(Number);
      const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const totalHrs = Number((data.sec / 3600).toFixed(2));
      let prod = 0;
      let achieved = 0;
      for (const sec of data.daySecs.values()) {
        if (sec / 3600 >= settings.min_productive_hours) prod++;
        if (sec / 3600 >= settings.daily_target_hours) achieved++;
      }
      return {
        month: mKey,
        total_hours: totalHrs,
        avg_daily_hours: Number((totalHrs / daysInMonth).toFixed(2)),
        productive_days: prod,
        target_achieved_days: achieved,
        consistency_pct: Number(((prod / daysInMonth) * 100).toFixed(1)),
      };
    });

  // Subject-wise breakdown
  const allSubjects = getSubjectsWithProgress(toDate);
  const subjectBreakdown = allSubjects
    .filter((sub) => !subjectId || sub.id === subjectId)
    .map((sub) => {
      const subSess = sessions.filter((s) => s.subject_id === sub.id);
      let lec = 0;
      let self = 0;
      let rev = 0;
      let prac = 0;
      for (const s of subSess) {
        const hrs = s.actual_seconds / 3600;
        const lower = s.activity_type.toLowerCase();
        if (lower.includes('lecture')) lec += hrs;
        else if (lower.includes('revision')) rev += hrs;
        else if (lower.includes('question') || lower.includes('mock')) prac += hrs;
        else self += hrs;
      }
      const total = lec + self + rev + prac;
      return {
        subject_id: sub.id,
        code: sub.code,
        name: sub.name,
        color: sub.color,
        lecture_hours: Number(lec.toFixed(2)),
        self_study_hours: Number(self.toFixed(2)),
        revision_hours: Number(rev.toFixed(2)),
        practice_hours: Number(prac.toFixed(2)),
        total_hours: Number(total.toFixed(2)),
        planned_hours: sub.planned_total_hours,
        completion_pct: sub.overall_completion_pct,
      };
    });

  // Subject trend across dates
  const trendMap = new Map<string, Record<string, string | number>>();
  for (const s of sessions) {
    const entry = trendMap.get(s.study_date) || { date: s.study_date };
    const code = s.subject_code || 'Other';
    entry[code] = Number((((entry[code] as number) || 0) + s.actual_seconds / 3600).toFixed(2));
    trendMap.set(s.study_date, entry);
  }
  const subjectTrends = Array.from(trendMap.values()).sort((a, b) =>
    String(a.date).localeCompare(String(b.date))
  );

  return {
    from: fromDate,
    to: toDate,
    subject_id: subjectId || null,
    daily: {
      target_hours: settings.daily_target_hours,
      series: dailySeries,
      hourly_distribution: hourlyDistribution,
      subject_distribution: subjectDist,
    },
    weekly: {
      current_week_hours: curWeekHours,
      previous_week_hours: prevWeekHours,
      week_delta_pct: weekDeltaPct,
      avg_daily_hours: Number((curWeekHours / 7).toFixed(2)),
      weekly_target_hours: settings.weekly_target_hours,
      weekly_achievement_pct:
        settings.weekly_target_hours > 0
          ? Number(((curWeekHours / settings.weekly_target_hours) * 100).toFixed(1))
          : 0,
      highest_day: highestDay,
      lowest_day: lowestDay,
      series: weeklySeries,
      subject_allocation: Array.from(curWeekSubMap.values()).map((v) => ({
        code: v.code,
        name: v.name,
        color: v.color,
        hours: Number((v.sec / 3600).toFixed(2)),
      })),
    },
    monthly: {
      current_month_hours: curMonthHours,
      previous_month_hours: prevMonthHours,
      month_delta_pct: monthDeltaPct,
      avg_daily_hours: Number((curMonthHours / daysElapsedInMonth).toFixed(2)),
      total_productive_days: curMonthProdDays,
      consistency_pct: Number(Math.min(100, (curMonthProdDays / daysElapsedInMonth) * 100).toFixed(1)),
      target_achieved_days: curMonthTargetDays,
      longest_session_hours: Number((longestSessionSec / 3600).toFixed(2)),
      longest_session_subject: longestSessionSubject,
      series: monthlySeries,
      subject_allocation: Array.from(curMonthSubMap.values()).map((v) => ({
        code: v.code,
        name: v.name,
        color: v.color,
        hours: Number((v.sec / 3600).toFixed(2)),
      })),
    },
    subjects: subjectBreakdown,
    subject_trends: subjectTrends,
  };
}

export function recordBackupHistory(
  backupType: BackupHistoryItem['backup_type'],
  filename: string,
  sizeBytes: number
): void {
  const db = getDb();
  db.prepare('INSERT INTO backup_history (backup_type, filename, size_bytes) VALUES (?, ?, ?)').run(
    backupType,
    filename,
    sizeBytes
  );
}

export function getBackupHistory(): BackupHistoryItem[] {
  const db = getDb();
  return db
    .prepare('SELECT id, backup_type, filename, size_bytes, created_at FROM backup_history ORDER BY id DESC LIMIT 30')
    .all() as BackupHistoryItem[];
}
