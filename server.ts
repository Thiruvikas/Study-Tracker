import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  addDays,
  formatDateUTC,
  getActiveTimer,
  getAnalytics,
  getBackupHistory,
  getCalendarYear,
  getDailyHistory,
  getDayDetail,
  getDb,
  getSettings,
  getStreaks,
  getSubjectsWithProgress,
  hasOverlappingSession,
  recomputeDailySummary,
  splitSessionAcrossMidnight,
  updateSettings,
} from './server/db.ts';
import {
  createJsonBackup,
  createSqliteBackupBuffer,
  generateCsvExport,
  generateExcelWorkbook,
  restoreJsonBackup,
  restoreSqliteBackupBuffer,
  type ExportType,
} from './server/exportService.ts';
import type { DashboardPayload, StudySession } from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateStr(v: unknown): v is string {
  return typeof v === 'string' && DATE_RE.test(v);
}

function parseOptionalInt(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

async function startServer() {
  // Initialize SQLite immediately on startup
  getDb();

  const app = express();
  app.use(express.json({ limit: '50mb' }));

  // =========================================================================
  // 1. DASHBOARD OVERVIEW
  // =========================================================================
  app.get('/api/dashboard', (req, res) => {
    try {
      const db = getDb();
      const todayDate = isValidDateStr(req.query.today) ? req.query.today : formatDateUTC(new Date());
      const settings = getSettings();
      const monthPrefix = todayDate.slice(0, 7);

      const todaySessions = db
        .prepare(
          `SELECT s.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM study_sessions s
           JOIN subjects sub ON sub.id = s.subject_id
           WHERE s.study_date = ?
           ORDER BY s.start_time DESC`
        )
        .all(todayDate) as StudySession[];

      const todaySec = todaySessions.reduce((acc, s) => acc + s.actual_seconds, 0);
      const todayHours = Number((todaySec / 3600).toFixed(2));
      const dailyTarget = settings.daily_target_hours;
      const remainingHours = Number(Math.max(0, dailyTarget - todayHours).toFixed(2));
      const achievementPct = dailyTarget > 0 ? Number(((todayHours / dailyTarget) * 100).toFixed(1)) : 0;

      const monthSec = (
        db
          .prepare('SELECT COALESCE(SUM(actual_seconds), 0) as sec FROM study_sessions WHERE substr(study_date, 1, 7) = ?')
          .get(monthPrefix) as { sec: number }
      ).sec;

      const todayTasks = db
        .prepare(
          `SELECT t.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM daily_tasks t
           JOIN subjects sub ON sub.id = t.subject_id
           WHERE t.planned_date = ?
           ORDER BY CASE t.status WHEN 'In Progress' THEN 1 WHEN 'Not Started' THEN 2 ELSE 3 END, t.id DESC`
        )
        .all(todayDate) as DashboardPayload['today_tasks'];

      const streaks = getStreaks(todayDate);
      const payload: DashboardPayload = {
        today_date: todayDate,
        today_hours: todayHours,
        daily_target_hours: dailyTarget,
        remaining_hours: remainingHours,
        achievement_pct: achievementPct,
        completed_sessions_today: todaySessions.length,
        current_streak: streaks.current_streak,
        longest_streak: streaks.longest_streak,
        month_total_hours: Number((monthSec / 3600).toFixed(2)),
        today_sessions: todaySessions,
        today_tasks: todayTasks,
        subjects: getSubjectsWithProgress(todayDate),
        active_timer: getActiveTimer(),
      };
      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load dashboard' });
    }
  });

  // =========================================================================
  // 2. DIGITAL STUDY TIMER (Persistent, Timestamp-Accurate, Midnight Split)
  // =========================================================================
  app.get('/api/timer/state', (_req, res) => {
    try {
      res.json({ active_timer: getActiveTimer() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch timer state' });
    }
  });

  app.post('/api/timer/start', (req, res) => {
    try {
      const db = getDb();
      const existing = getActiveTimer();
      if (existing) {
        return res.status(409).json({
          error: 'A study session timer is already active. Pause, resume, or stop the current session first.',
        });
      }

      const subjectId = parseOptionalInt(req.body.subject_id);
      if (!subjectId) {
        return res.status(400).json({ error: 'Please select a CA Final subject before starting the timer.' });
      }
      const subjectExists = db.prepare('SELECT id FROM subjects WHERE id = ?').get(subjectId);
      if (!subjectExists) {
        return res.status(404).json({ error: 'Selected subject was not found.' });
      }

      const chapter = typeof req.body.chapter === 'string' ? req.body.chapter.trim() : '';
      const activityType =
        typeof req.body.activity_type === 'string' && req.body.activity_type.trim()
          ? req.body.activity_type.trim()
          : 'Self-study';
      const remarks = typeof req.body.remarks === 'string' ? req.body.remarks.trim() : '';
      const startedAt = new Date().toISOString();

      // Prevent starting inside an already recorded future/overlapping session
      const overlap = hasOverlappingSession(startedAt, new Date(Date.now() + 1000).toISOString());
      if (overlap) {
        return res.status(409).json({
          error: `Cannot start timer: overlaps with an existing ${overlap.subject_code} session on ${overlap.study_date}.`,
        });
      }

      db.prepare(
        `INSERT INTO active_timer (id, subject_id, chapter, activity_type, remarks, started_at, status, paused_at, accumulated_paused_seconds, updated_at)
         VALUES (1, ?, ?, ?, ?, ?, 'running', NULL, 0, datetime('now'))`
      ).run(subjectId, chapter, activityType, remarks, startedAt);

      res.status(201).json({ active_timer: getActiveTimer() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to start timer' });
    }
  });

  app.post('/api/timer/pause', (_req, res) => {
    try {
      const db = getDb();
      const active = getActiveTimer();
      if (!active) return res.status(404).json({ error: 'No active study timer found.' });
      if (active.status === 'paused') return res.json({ active_timer: active });

      const pausedAt = new Date().toISOString();
      db.prepare("UPDATE active_timer SET status = 'paused', paused_at = ?, updated_at = datetime('now') WHERE id = 1").run(
        pausedAt
      );
      res.json({ active_timer: getActiveTimer() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to pause timer' });
    }
  });

  app.post('/api/timer/resume', (_req, res) => {
    try {
      const db = getDb();
      const active = getActiveTimer();
      if (!active) return res.status(404).json({ error: 'No active study timer found.' });
      if (active.status === 'running') return res.json({ active_timer: active });

      const nowMs = Date.now();
      const pausedMs = active.paused_at ? new Date(active.paused_at).getTime() : nowMs;
      const addedPausedSec = Math.max(0, Math.round((nowMs - pausedMs) / 1000));
      const newAccumulated = active.accumulated_paused_seconds + addedPausedSec;

      db.prepare(
        "UPDATE active_timer SET status = 'running', paused_at = NULL, accumulated_paused_seconds = ?, updated_at = datetime('now') WHERE id = 1"
      ).run(newAccumulated);
      res.json({ active_timer: getActiveTimer() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to resume timer' });
    }
  });

  app.patch('/api/timer/meta', (req, res) => {
    try {
      const db = getDb();
      const active = getActiveTimer();
      if (!active) return res.status(404).json({ error: 'No active study timer found.' });

      const subjectId = parseOptionalInt(req.body.subject_id) || active.subject_id;
      const chapter = typeof req.body.chapter === 'string' ? req.body.chapter.trim() : active.chapter;
      const activityType =
        typeof req.body.activity_type === 'string' && req.body.activity_type.trim()
          ? req.body.activity_type.trim()
          : active.activity_type;
      const remarks = typeof req.body.remarks === 'string' ? req.body.remarks.trim() : active.remarks;

      db.prepare(
        "UPDATE active_timer SET subject_id = ?, chapter = ?, activity_type = ?, remarks = ?, updated_at = datetime('now') WHERE id = 1"
      ).run(subjectId, chapter, activityType, remarks);

      res.json({ active_timer: getActiveTimer() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update timer details' });
    }
  });

  app.post('/api/timer/stop', (req, res) => {
    try {
      const db = getDb();
      const active = getActiveTimer();
      if (!active) return res.status(404).json({ error: 'No active study timer found.' });

      const tzOffsetMinutes = typeof req.body.tz_offset_minutes === 'number' ? req.body.tz_offset_minutes : 0;
      const finalRemarks = typeof req.body.remarks === 'string' ? req.body.remarks.trim() : active.remarks;
      const finalChapter = typeof req.body.chapter === 'string' ? req.body.chapter.trim() : active.chapter;

      const endIso = new Date().toISOString();
      let totalPausedSec = active.accumulated_paused_seconds;
      if (active.status === 'paused' && active.paused_at) {
        totalPausedSec += Math.max(0, Math.round((new Date(endIso).getTime() - new Date(active.paused_at).getTime()) / 1000));
      }

      const startMs = new Date(active.started_at).getTime();
      const endMs = new Date(endIso).getTime();
      const actualSec = Math.max(0, Math.round((endMs - startMs) / 1000) - totalPausedSec);

      if (actualSec < 1) {
        db.prepare('DELETE FROM active_timer WHERE id = 1').run();
        return res.status(400).json({ error: 'Session had 0 seconds of active study time and was not saved.' });
      }

      const segments = splitSessionAcrossMidnight(active.started_at, endIso, totalPausedSec, tzOffsetMinutes);
      for (const seg of segments) {
        const overlap = hasOverlappingSession(seg.start_time, seg.end_time);
        if (overlap) {
          return res.status(409).json({
            error: `Session overlaps with existing ${overlap.subject_code} record on ${overlap.study_date}. Please resolve overlap before saving.`,
          });
        }
      }

      const insertStmt = db.prepare(
        `INSERT INTO study_sessions (study_date, subject_id, chapter, activity_type, start_time, end_time, paused_seconds, actual_seconds, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      const createdIds: number[] = [];
      const touchedDates = new Set<string>();

      const tx = db.transaction(() => {
        for (const seg of segments) {
          const info = insertStmt.run(
            seg.study_date,
            active.subject_id,
            finalChapter,
            active.activity_type,
            seg.start_time,
            seg.end_time,
            seg.paused_seconds,
            seg.actual_seconds,
            finalRemarks
          );
          createdIds.push(Number(info.lastInsertRowid));
          touchedDates.add(seg.study_date);
        }
        db.prepare('DELETE FROM active_timer WHERE id = 1').run();
        for (const d of touchedDates) {
          recomputeDailySummary(d);
        }
      });
      tx();

      const savedSessions = db
        .prepare(
          `SELECT s.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM study_sessions s JOIN subjects sub ON sub.id = s.subject_id
           WHERE s.id IN (${createdIds.map(() => '?').join(',')})`
        )
        .all(...createdIds) as StudySession[];

      res.json({ saved_sessions: savedSessions, split_across_midnight: segments.length > 1 });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to stop and save session' });
    }
  });

  app.post('/api/timer/discard', (_req, res) => {
    try {
      const db = getDb();
      db.prepare('DELETE FROM active_timer WHERE id = 1').run();
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to discard timer' });
    }
  });

  // =========================================================================
  // 3. STUDY SESSIONS (List, Manual Add, Edit, Delete)
  // =========================================================================
  app.get('/api/sessions', (req, res) => {
    try {
      const db = getDb();
      const where: string[] = [];
      const params: Array<string | number> = [];

      if (isValidDateStr(req.query.from)) {
        where.push('s.study_date >= ?');
        params.push(req.query.from);
      }
      if (isValidDateStr(req.query.to)) {
        where.push('s.study_date <= ?');
        params.push(req.query.to);
      }
      const subjectId = parseOptionalInt(req.query.subjectId);
      if (subjectId) {
        where.push('s.subject_id = ?');
        params.push(subjectId);
      }
      if (typeof req.query.activityType === 'string' && req.query.activityType.trim()) {
        where.push('s.activity_type = ?');
        params.push(req.query.activityType.trim());
      }
      if (typeof req.query.search === 'string' && req.query.search.trim()) {
        const q = `%${req.query.search.trim()}%`;
        where.push('(s.chapter LIKE ? OR s.remarks LIKE ? OR sub.code LIKE ? OR sub.name LIKE ?)');
        params.push(q, q, q, q);
      }

      const sessions = db
        .prepare(
          `SELECT s.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM study_sessions s
           JOIN subjects sub ON sub.id = s.subject_id
           ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
           ORDER BY s.study_date DESC, s.start_time DESC`
        )
        .all(...params) as StudySession[];

      res.json({ sessions });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load sessions' });
    }
  });

  app.post('/api/sessions', (req, res) => {
    try {
      const db = getDb();
      const subjectId = parseOptionalInt(req.body.subject_id);
      if (!subjectId) return res.status(400).json({ error: 'Subject is required.' });

      const startIso = String(req.body.start_time || '');
      const endIso = String(req.body.end_time || '');
      const startMs = new Date(startIso).getTime();
      const endMs = new Date(endIso).getTime();
      if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
        return res.status(400).json({ error: 'End time must be strictly after start time.' });
      }

      const pausedSec = Math.max(0, Math.round(Number(req.body.paused_seconds || 0)));
      const totalElapsed = Math.round((endMs - startMs) / 1000);
      if (pausedSec >= totalElapsed) {
        return res.status(400).json({ error: 'Paused duration must be less than total session duration.' });
      }

      const tzOffsetMinutes = typeof req.body.tz_offset_minutes === 'number' ? req.body.tz_offset_minutes : 0;
      const segments = splitSessionAcrossMidnight(
        new Date(startMs).toISOString(),
        new Date(endMs).toISOString(),
        pausedSec,
        tzOffsetMinutes
      );

      for (const seg of segments) {
        const overlap = hasOverlappingSession(seg.start_time, seg.end_time);
        if (overlap) {
          return res.status(409).json({
            error: `Overlaps with existing ${overlap.subject_code} session on ${overlap.study_date}. Overlapping study sessions are not permitted.`,
          });
        }
      }

      const chapter = typeof req.body.chapter === 'string' ? req.body.chapter.trim() : '';
      const activityType =
        typeof req.body.activity_type === 'string' && req.body.activity_type.trim()
          ? req.body.activity_type.trim()
          : 'Self-study';
      const remarks = typeof req.body.remarks === 'string' ? req.body.remarks.trim() : '';

      const insertStmt = db.prepare(
        `INSERT INTO study_sessions (study_date, subject_id, chapter, activity_type, start_time, end_time, paused_seconds, actual_seconds, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      const createdIds: number[] = [];
      const tx = db.transaction(() => {
        for (const seg of segments) {
          const info = insertStmt.run(
            seg.study_date,
            subjectId,
            chapter,
            activityType,
            seg.start_time,
            seg.end_time,
            seg.paused_seconds,
            seg.actual_seconds,
            remarks
          );
          createdIds.push(Number(info.lastInsertRowid));
          recomputeDailySummary(seg.study_date);
        }
      });
      tx();

      res.status(201).json({ ids: createdIds, split_across_midnight: segments.length > 1 });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create study session' });
    }
  });

  app.put('/api/sessions/:id', (req, res) => {
    try {
      const db = getDb();
      const id = parseOptionalInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid session ID.' });

      const existing = db.prepare('SELECT * FROM study_sessions WHERE id = ?').get(id) as StudySession | undefined;
      if (!existing) return res.status(404).json({ error: 'Session not found.' });

      const subjectId = parseOptionalInt(req.body.subject_id) || existing.subject_id;
      const startIso = typeof req.body.start_time === 'string' ? req.body.start_time : existing.start_time;
      const endIso = typeof req.body.end_time === 'string' ? req.body.end_time : existing.end_time;
      const startMs = new Date(startIso).getTime();
      const endMs = new Date(endIso).getTime();
      if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
        return res.status(400).json({ error: 'End time must be after start time.' });
      }

      const pausedSec =
        req.body.paused_seconds !== undefined
          ? Math.max(0, Math.round(Number(req.body.paused_seconds)))
          : existing.paused_seconds;
      const elapsedSec = Math.round((endMs - startMs) / 1000);
      if (pausedSec >= elapsedSec) {
        return res.status(400).json({ error: 'Paused duration must be less than elapsed session time.' });
      }
      const actualSec = elapsedSec - pausedSec;

      const overlap = hasOverlappingSession(new Date(startMs).toISOString(), new Date(endMs).toISOString(), id);
      if (overlap) {
        return res.status(409).json({
          error: `Updated time range overlaps with ${overlap.subject_code} session on ${overlap.study_date}.`,
        });
      }

      const studyDate = isValidDateStr(req.body.study_date) ? req.body.study_date : existing.study_date;
      const chapter = typeof req.body.chapter === 'string' ? req.body.chapter.trim() : existing.chapter;
      const activityType =
        typeof req.body.activity_type === 'string' && req.body.activity_type.trim()
          ? req.body.activity_type.trim()
          : existing.activity_type;
      const remarks = typeof req.body.remarks === 'string' ? req.body.remarks.trim() : existing.remarks;

      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE study_sessions
           SET study_date = ?, subject_id = ?, chapter = ?, activity_type = ?, start_time = ?, end_time = ?,
               paused_seconds = ?, actual_seconds = ?, remarks = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          studyDate,
          subjectId,
          chapter,
          activityType,
          new Date(startMs).toISOString(),
          new Date(endMs).toISOString(),
          pausedSec,
          actualSec,
          remarks,
          id
        );
        recomputeDailySummary(existing.study_date);
        if (studyDate !== existing.study_date) {
          recomputeDailySummary(studyDate);
        }
      });
      tx();

      const updated = db
        .prepare(
          `SELECT s.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM study_sessions s JOIN subjects sub ON sub.id = s.subject_id WHERE s.id = ?`
        )
        .get(id);
      res.json({ session: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update session' });
    }
  });

  app.delete('/api/sessions/:id', (req, res) => {
    try {
      const db = getDb();
      const id = parseOptionalInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid session ID.' });

      const existing = db.prepare('SELECT study_date FROM study_sessions WHERE id = ?').get(id) as
        | { study_date: string }
        | undefined;
      if (!existing) return res.status(404).json({ error: 'Session not found.' });

      const tx = db.transaction(() => {
        db.prepare('DELETE FROM study_sessions WHERE id = ?').run(id);
        recomputeDailySummary(existing.study_date);
      });
      tx();
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete session' });
    }
  });

  // =========================================================================
  // 4. DAY-WISE STUDY HISTORY & DAILY REMARKS
  // =========================================================================
  app.get('/api/history', (req, res) => {
    try {
      const history = getDailyHistory({
        from: isValidDateStr(req.query.from) ? req.query.from : undefined,
        to: isValidDateStr(req.query.to) ? req.query.to : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        subjectId: parseOptionalInt(req.query.subjectId),
      });
      res.json({ history });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load study history' });
    }
  });

  app.get('/api/day/:date', (req, res) => {
    try {
      if (!isValidDateStr(req.params.date)) {
        return res.status(400).json({ error: 'Date must be in YYYY-MM-DD format.' });
      }
      res.json(getDayDetail(req.params.date));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load day details' });
    }
  });

  app.put('/api/remarks/:date', (req, res) => {
    try {
      if (!isValidDateStr(req.params.date)) {
        return res.status(400).json({ error: 'Date must be in YYYY-MM-DD format.' });
      }
      const db = getDb();
      const payload = {
        general_observations: String(req.body.general_observations || '').trim(),
        reduced_productivity_reasons: String(req.body.reduced_productivity_reasons || '').trim(),
        distractions: String(req.body.distractions || '').trim(),
        personal_reflections: String(req.body.personal_reflections || '').trim(),
        areas_for_improvement: String(req.body.areas_for_improvement || '').trim(),
        important_events: String(req.body.important_events || '').trim(),
      };

      db.prepare(
        `INSERT INTO daily_remarks (
           study_date, general_observations, reduced_productivity_reasons, distractions,
           personal_reflections, areas_for_improvement, important_events, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(study_date) DO UPDATE SET
           general_observations = excluded.general_observations,
           reduced_productivity_reasons = excluded.reduced_productivity_reasons,
           distractions = excluded.distractions,
           personal_reflections = excluded.personal_reflections,
           areas_for_improvement = excluded.areas_for_improvement,
           important_events = excluded.important_events,
           updated_at = datetime('now')`
      ).run(
        req.params.date,
        payload.general_observations,
        payload.reduced_productivity_reasons,
        payload.distractions,
        payload.personal_reflections,
        payload.areas_for_improvement,
        payload.important_events
      );

      const saved = db.prepare('SELECT * FROM daily_remarks WHERE study_date = ?').get(req.params.date);
      res.json({ remarks: saved });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save daily remarks' });
    }
  });

  // =========================================================================
  // 5. STUDY CALENDAR HEATMAP & STREAKS
  // =========================================================================
  app.get('/api/calendar/:year', (req, res) => {
    try {
      const year = Number(req.params.year);
      if (!Number.isInteger(year) || year < 2000 || year > 2100) {
        return res.status(400).json({ error: 'Invalid calendar year.' });
      }
      const todayDate = isValidDateStr(req.query.today) ? req.query.today : formatDateUTC(new Date());
      res.json(getCalendarYear(year, todayDate));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load calendar heatmap' });
    }
  });

  // =========================================================================
  // 6. CA FINAL SUBJECT TRACKER
  // =========================================================================
  app.get('/api/subjects', (req, res) => {
    try {
      const todayDate = isValidDateStr(req.query.today) ? req.query.today : formatDateUTC(new Date());
      res.json({ subjects: getSubjectsWithProgress(todayDate) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load subjects' });
    }
  });

  app.put('/api/subjects/:id', (req, res) => {
    try {
      const db = getDb();
      const id = parseOptionalInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid subject ID.' });

      const existing = db.prepare('SELECT * FROM subjects WHERE id = ?').get(id) as
        | { id: number; code: string; name: string; color: string; chapters_json: string }
        | undefined;
      if (!existing) return res.status(404).json({ error: 'Subject not found.' });

      const code = typeof req.body.code === 'string' && req.body.code.trim() ? req.body.code.trim() : existing.code;
      const name = typeof req.body.name === 'string' && req.body.name.trim() ? req.body.name.trim() : existing.name;
      const color = typeof req.body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.color)
        ? req.body.color
        : existing.color;
      const chaptersJson = Array.isArray(req.body.chapters)
        ? JSON.stringify(req.body.chapters.map((c: unknown) => String(c).trim()).filter(Boolean))
        : existing.chapters_json;

      const tx = db.transaction(() => {
        db.prepare(
          "UPDATE subjects SET code = ?, name = ?, color = ?, chapters_json = ?, updated_at = datetime('now') WHERE id = ?"
        ).run(code, name, color, chaptersJson, id);

        const prog = db.prepare('SELECT * FROM subject_progress WHERE subject_id = ?').get(id) as
          | Record<string, unknown>
          | undefined;

        const plannedLec =
          req.body.planned_lecture_hours !== undefined
            ? Math.max(0, Number(req.body.planned_lecture_hours))
            : Number(prog?.planned_lecture_hours || 0);
        const compLecManual =
          req.body.completed_lecture_hours_manual !== undefined
            ? Math.max(0, Number(req.body.completed_lecture_hours_manual))
            : Number(prog?.completed_lecture_hours_manual || 0);
        const plannedSelf =
          req.body.planned_self_study_hours !== undefined
            ? Math.max(0, Number(req.body.planned_self_study_hours))
            : Number(prog?.planned_self_study_hours || 0);
        const plannedRev =
          req.body.planned_revision_hours !== undefined
            ? Math.max(0, Number(req.body.planned_revision_hours))
            : Number(prog?.planned_revision_hours || 0);
        const targetDate =
          req.body.target_completion_date !== undefined
            ? isValidDateStr(req.body.target_completion_date)
              ? req.body.target_completion_date
              : null
            : (prog?.target_completion_date as string | null) || null;
        const totalChap =
          req.body.total_chapters !== undefined
            ? Math.max(0, Math.round(Number(req.body.total_chapters)))
            : Number(prog?.total_chapters || 0);
        const compChap =
          req.body.completed_chapters !== undefined
            ? Math.max(0, Math.min(totalChap || 999, Math.round(Number(req.body.completed_chapters))))
            : Number(prog?.completed_chapters || 0);
        const prepStatus =
          typeof req.body.prep_status === 'string' &&
          ['Not Started', 'In Progress', 'Revision Phase', 'Completed'].includes(req.body.prep_status)
            ? req.body.prep_status
            : String(prog?.prep_status || 'Not Started');

        db.prepare(
          `INSERT INTO subject_progress (
             subject_id, planned_lecture_hours, completed_lecture_hours_manual,
             planned_self_study_hours, planned_revision_hours, target_completion_date,
             total_chapters, completed_chapters, prep_status, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(subject_id) DO UPDATE SET
             planned_lecture_hours = excluded.planned_lecture_hours,
             completed_lecture_hours_manual = excluded.completed_lecture_hours_manual,
             planned_self_study_hours = excluded.planned_self_study_hours,
             planned_revision_hours = excluded.planned_revision_hours,
             target_completion_date = excluded.target_completion_date,
             total_chapters = excluded.total_chapters,
             completed_chapters = excluded.completed_chapters,
             prep_status = excluded.prep_status,
             updated_at = datetime('now')`
        ).run(id, plannedLec, compLecManual, plannedSelf, plannedRev, targetDate, totalChap, compChap, prepStatus);
      });
      tx();

      const todayDate = isValidDateStr(req.body.today) ? req.body.today : formatDateUTC(new Date());
      const updated = getSubjectsWithProgress(todayDate).find((s) => s.id === id);
      res.json({ subject: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update subject' });
    }
  });

  // =========================================================================
  // 7. DAILY COMPLETION TRACKER (TASKS)
  // =========================================================================
  app.get('/api/tasks', (req, res) => {
    try {
      const db = getDb();
      const where: string[] = [];
      const params: Array<string | number> = [];

      if (isValidDateStr(req.query.date)) {
        where.push('t.planned_date = ?');
        params.push(req.query.date);
      }
      if (isValidDateStr(req.query.from)) {
        where.push('t.planned_date >= ?');
        params.push(req.query.from);
      }
      if (isValidDateStr(req.query.to)) {
        where.push('t.planned_date <= ?');
        params.push(req.query.to);
      }
      const subjectId = parseOptionalInt(req.query.subjectId);
      if (subjectId) {
        where.push('t.subject_id = ?');
        params.push(subjectId);
      }
      if (typeof req.query.status === 'string' && req.query.status.trim()) {
        where.push('t.status = ?');
        params.push(req.query.status.trim());
      }
      if (typeof req.query.category === 'string' && req.query.category.trim()) {
        where.push('t.category = ?');
        params.push(req.query.category.trim());
      }
      if (typeof req.query.search === 'string' && req.query.search.trim()) {
        const q = `%${req.query.search.trim()}%`;
        where.push('(t.description LIKE ? OR t.chapter LIKE ? OR t.remarks LIKE ?)');
        params.push(q, q, q);
      }

      const tasks = db
        .prepare(
          `SELECT t.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM daily_tasks t
           JOIN subjects sub ON sub.id = t.subject_id
           ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
           ORDER BY t.planned_date DESC, CASE t.status WHEN 'In Progress' THEN 1 WHEN 'Not Started' THEN 2 ELSE 3 END, t.id DESC`
        )
        .all(...params);

      res.json({ tasks });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load tasks' });
    }
  });

  app.post('/api/tasks', (req, res) => {
    try {
      const db = getDb();
      const subjectId = parseOptionalInt(req.body.subject_id);
      const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
      const category = typeof req.body.category === 'string' ? req.body.category.trim() : '';
      const plannedDate = isValidDateStr(req.body.planned_date) ? req.body.planned_date : formatDateUTC(new Date());

      if (!subjectId) return res.status(400).json({ error: 'Please select a subject.' });
      if (!description) return res.status(400).json({ error: 'Task description is required.' });
      if (!category) return res.status(400).json({ error: 'Task category is required.' });

      const status = ['Not Started', 'In Progress', 'Completed'].includes(req.body.status)
        ? req.body.status
        : 'Not Started';
      const completedDate =
        status === 'Completed'
          ? isValidDateStr(req.body.completed_date)
            ? req.body.completed_date
            : plannedDate
          : null;

      const info = db
        .prepare(
          `INSERT INTO daily_tasks (subject_id, chapter, category, description, planned_date, status, completed_date, remarks)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          subjectId,
          String(req.body.chapter || '').trim(),
          category,
          description,
          plannedDate,
          status,
          completedDate,
          String(req.body.remarks || '').trim()
        );

      const created = db
        .prepare(
          `SELECT t.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM daily_tasks t JOIN subjects sub ON sub.id = t.subject_id WHERE t.id = ?`
        )
        .get(info.lastInsertRowid);
      res.status(201).json({ task: created });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create task' });
    }
  });

  app.put('/api/tasks/:id', (req, res) => {
    try {
      const db = getDb();
      const id = parseOptionalInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid task ID.' });

      const existing = db.prepare('SELECT * FROM daily_tasks WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) return res.status(404).json({ error: 'Task not found.' });

      const subjectId = parseOptionalInt(req.body.subject_id) || Number(existing.subject_id);
      const chapter = req.body.chapter !== undefined ? String(req.body.chapter).trim() : String(existing.chapter);
      const category =
        typeof req.body.category === 'string' && req.body.category.trim()
          ? req.body.category.trim()
          : String(existing.category);
      const description =
        typeof req.body.description === 'string' && req.body.description.trim()
          ? req.body.description.trim()
          : String(existing.description);
      const plannedDate = isValidDateStr(req.body.planned_date)
        ? req.body.planned_date
        : String(existing.planned_date);
      const status =
        typeof req.body.status === 'string' && ['Not Started', 'In Progress', 'Completed'].includes(req.body.status)
          ? req.body.status
          : String(existing.status);
      const completedDate =
        status === 'Completed'
          ? isValidDateStr(req.body.completed_date)
            ? req.body.completed_date
            : (existing.completed_date as string | null) || formatDateUTC(new Date())
          : null;
      const remarks = req.body.remarks !== undefined ? String(req.body.remarks).trim() : String(existing.remarks);

      db.prepare(
        `UPDATE daily_tasks
         SET subject_id = ?, chapter = ?, category = ?, description = ?, planned_date = ?,
             status = ?, completed_date = ?, remarks = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(subjectId, chapter, category, description, plannedDate, status, completedDate, remarks, id);

      const updated = db
        .prepare(
          `SELECT t.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM daily_tasks t JOIN subjects sub ON sub.id = t.subject_id WHERE t.id = ?`
        )
        .get(id);
      res.json({ task: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update task' });
    }
  });

  app.delete('/api/tasks/:id', (req, res) => {
    try {
      const db = getDb();
      const id = parseOptionalInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid task ID.' });
      db.prepare('DELETE FROM daily_tasks WHERE id = ?').run(id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete task' });
    }
  });

  app.post('/api/tasks/carry-forward', (req, res) => {
    try {
      const db = getDb();
      const targetDate = isValidDateStr(req.body.target_date) ? req.body.target_date : formatDateUTC(new Date());
      const info = db
        .prepare(
          `UPDATE daily_tasks
           SET carried_from_date = COALESCE(carried_from_date, planned_date),
               planned_date = ?,
               updated_at = datetime('now')
           WHERE planned_date < ? AND status != 'Completed'`
        )
        .run(targetDate, targetDate);

      res.json({ carried_count: info.changes, target_date: targetDate });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to carry forward tasks' });
    }
  });

  // =========================================================================
  // 8. LEARNING JOURNAL
  // =========================================================================
  app.get('/api/journal', (req, res) => {
    try {
      const db = getDb();
      const where: string[] = [];
      const params: Array<string | number> = [];

      if (isValidDateStr(req.query.from)) {
        where.push('j.entry_date >= ?');
        params.push(req.query.from);
      }
      if (isValidDateStr(req.query.to)) {
        where.push('j.entry_date <= ?');
        params.push(req.query.to);
      }
      const subjectId = parseOptionalInt(req.query.subjectId);
      if (subjectId) {
        where.push('j.subject_id = ?');
        params.push(subjectId);
      }
      if (typeof req.query.search === 'string' && req.query.search.trim()) {
        const q = `%${req.query.search.trim()}%`;
        where.push(
          '(j.topics_covered LIKE ? OR j.key_learnings LIKE ? OR j.achievements LIKE ? OR j.challenges_faced LIKE ? OR j.tomorrows_priorities LIKE ? OR COALESCE(sub.code, \'\') LIKE ? OR COALESCE(sub.name, \'\') LIKE ?)'
        );
        params.push(q, q, q, q, q, q, q);
      }

      const entries = db
        .prepare(
          `SELECT j.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM learning_journal j
           LEFT JOIN subjects sub ON sub.id = j.subject_id
           ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
           ORDER BY j.entry_date DESC, j.id DESC`
        )
        .all(...params);
      res.json({ entries });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load learning journal' });
    }
  });

  app.post('/api/journal', (req, res) => {
    try {
      const db = getDb();
      const entryDate = isValidDateStr(req.body.entry_date) ? req.body.entry_date : formatDateUTC(new Date());
      const subjectId = parseOptionalInt(req.body.subject_id) || null;
      const topics = String(req.body.topics_covered || '').trim();
      const learnings = String(req.body.key_learnings || '').trim();
      const achievements = String(req.body.achievements || '').trim();
      const challenges = String(req.body.challenges_faced || '').trim();
      const priorities = String(req.body.tomorrows_priorities || '').trim();

      if (!topics && !learnings && !achievements && !challenges && !priorities) {
        return res.status(400).json({ error: 'Please fill in at least one journal section before saving.' });
      }

      const info = db
        .prepare(
          `INSERT INTO learning_journal (entry_date, subject_id, topics_covered, key_learnings, achievements, challenges_faced, tomorrows_priorities)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(entryDate, subjectId, topics, learnings, achievements, challenges, priorities);

      const created = db
        .prepare(
          `SELECT j.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM learning_journal j LEFT JOIN subjects sub ON sub.id = j.subject_id WHERE j.id = ?`
        )
        .get(info.lastInsertRowid);
      res.status(201).json({ entry: created });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save journal entry' });
    }
  });

  app.put('/api/journal/:id', (req, res) => {
    try {
      const db = getDb();
      const id = parseOptionalInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid journal entry ID.' });

      const existing = db.prepare('SELECT * FROM learning_journal WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) return res.status(404).json({ error: 'Journal entry not found.' });

      const entryDate = isValidDateStr(req.body.entry_date) ? req.body.entry_date : String(existing.entry_date);
      const subjectId =
        req.body.subject_id === null || req.body.subject_id === ''
          ? null
          : parseOptionalInt(req.body.subject_id) ?? (existing.subject_id as number | null);

      db.prepare(
        `UPDATE learning_journal
         SET entry_date = ?, subject_id = ?, topics_covered = ?, key_learnings = ?,
             achievements = ?, challenges_faced = ?, tomorrows_priorities = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        entryDate,
        subjectId,
        req.body.topics_covered !== undefined ? String(req.body.topics_covered).trim() : String(existing.topics_covered),
        req.body.key_learnings !== undefined ? String(req.body.key_learnings).trim() : String(existing.key_learnings),
        req.body.achievements !== undefined ? String(req.body.achievements).trim() : String(existing.achievements),
        req.body.challenges_faced !== undefined ? String(req.body.challenges_faced).trim() : String(existing.challenges_faced),
        req.body.tomorrows_priorities !== undefined
          ? String(req.body.tomorrows_priorities).trim()
          : String(existing.tomorrows_priorities),
        id
      );

      const updated = db
        .prepare(
          `SELECT j.*, sub.code as subject_code, sub.name as subject_name, sub.color as subject_color
           FROM learning_journal j LEFT JOIN subjects sub ON sub.id = j.subject_id WHERE j.id = ?`
        )
        .get(id);
      res.json({ entry: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update journal entry' });
    }
  });

  app.delete('/api/journal/:id', (req, res) => {
    try {
      const db = getDb();
      const id = parseOptionalInt(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid journal entry ID.' });
      db.prepare('DELETE FROM learning_journal WHERE id = ?').run(id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete journal entry' });
    }
  });

  // =========================================================================
  // 9. ANALYTICS & REPORTS
  // =========================================================================
  app.get('/api/analytics', (req, res) => {
    try {
      const today = isValidDateStr(req.query.to) ? req.query.to : formatDateUTC(new Date());
      const from = isValidDateStr(req.query.from) ? req.query.from : addDays(today, -29);
      const subjectId = parseOptionalInt(req.query.subjectId) || null;
      res.json(getAnalytics(from, today, subjectId));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate analytics' });
    }
  });

  // =========================================================================
  // 10. EXCEL EXPORT, CSV EXPORT & DATABASE BACKUP / RESTORE
  // =========================================================================
  const VALID_EXPORT_TYPES = new Set<ExportType>([
    'complete',
    'daily_summaries',
    'sessions',
    'subjects',
    'tasks',
    'journal',
    'remarks',
    'weekly',
    'monthly',
    'database_tables',
  ]);

  app.get('/api/export/xlsx', async (req, res) => {
    try {
      const type = (typeof req.query.type === 'string' && VALID_EXPORT_TYPES.has(req.query.type as ExportType)
        ? req.query.type
        : 'complete') as ExportType;
      const scope = req.query.scope === 'filtered' ? 'filtered' : 'all';

      const { buffer, filename } = await generateExcelWorkbook({
        type,
        scope,
        from: isValidDateStr(req.query.from) ? req.query.from : undefined,
        to: isValidDateStr(req.query.to) ? req.query.to : undefined,
        subjectId: parseOptionalInt(req.query.subjectId),
        activityType: typeof req.query.activityType === 'string' && req.query.activityType.trim()
          ? req.query.activityType.trim()
          : undefined,
        today: isValidDateStr(req.query.today) ? req.query.today : undefined,
      });

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate Excel workbook' });
    }
  });

  app.get('/api/export/csv', (req, res) => {
    try {
      const type = (typeof req.query.type === 'string' && VALID_EXPORT_TYPES.has(req.query.type as ExportType)
        ? req.query.type
        : 'sessions') as ExportType;
      const scope = req.query.scope === 'filtered' ? 'filtered' : 'all';

      const { content, filename } = generateCsvExport({
        type,
        scope,
        from: isValidDateStr(req.query.from) ? req.query.from : undefined,
        to: isValidDateStr(req.query.to) ? req.query.to : undefined,
        subjectId: parseOptionalInt(req.query.subjectId),
        activityType: typeof req.query.activityType === 'string' && req.query.activityType.trim()
          ? req.query.activityType.trim()
          : undefined,
        today: isValidDateStr(req.query.today) ? req.query.today : undefined,
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(content);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate CSV export' });
    }
  });

  app.get('/api/backup/history', (_req, res) => {
    try {
      res.json({ history: getBackupHistory() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load backup history' });
    }
  });

  app.get('/api/backup/json', (_req, res) => {
    try {
      const { json, filename } = createJsonBackup();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(json);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create JSON backup' });
    }
  });

  app.post('/api/restore/json', (req, res) => {
    try {
      const result = restoreJsonBackup(req.body);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to restore JSON backup' });
    }
  });

  app.get('/api/backup/sqlite', async (_req, res) => {
    try {
      const { buffer, filename } = await createSqliteBackupBuffer();
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create SQLite backup' });
    }
  });

  app.post(
    '/api/restore/sqlite',
    express.raw({ type: 'application/octet-stream', limit: '50mb' }),
    (req, res) => {
      try {
        if (!Buffer.isBuffer(req.body)) {
          return res.status(400).json({ error: 'Expected raw SQLite binary payload.' });
        }
        restoreSqliteBackupBuffer(req.body);
        res.json({ ok: true, message: 'SQLite database restored successfully.' });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to restore SQLite database' });
      }
    }
  );

  // =========================================================================
  // 11. SETTINGS & CONFIGURATION
  // =========================================================================
  app.get('/api/settings', (_req, res) => {
    try {
      res.json({ settings: getSettings() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch settings' });
    }
  });

  app.put('/api/settings', (req, res) => {
    try {
      const body = req.body || {};
      if (body.daily_target_hours !== undefined) {
        const val = Number(body.daily_target_hours);
        if (Number.isNaN(val) || val < 1 || val > 24) {
          return res.status(400).json({ error: 'Daily study target must be between 1 and 24 hours.' });
        }
      }
      if (body.weekly_target_hours !== undefined) {
        const val = Number(body.weekly_target_hours);
        if (Number.isNaN(val) || val < 1 || val > 168) {
          return res.status(400).json({ error: 'Weekly study target must be between 1 and 168 hours.' });
        }
      }
      if (body.min_productive_hours !== undefined) {
        const val = Number(body.min_productive_hours);
        if (Number.isNaN(val) || val < 0.5 || val > 24) {
          return res.status(400).json({ error: 'Minimum productive-day hours must be between 0.5 and 24.' });
        }
      }
      const updated = updateSettings(body);
      res.json({ settings: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update settings' });
    }
  });

  // =========================================================================
  // FRONTEND SERVING (Vite dev middleware OR production dist)
  // =========================================================================
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CA Final Study Tracker running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
