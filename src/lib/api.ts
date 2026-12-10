import type {
  ActiveTimerState,
  AnalyticsPayload,
  AppSettings,
  BackupHistoryItem,
  CalendarYearResponse,
  DailyRemarksRecord,
  DailySummaryRecord,
  DailyTask,
  DashboardPayload,
  DayDetailPayload,
  LearningJournalEntry,
  StudySession,
  SubjectWithProgress,
} from '../shared/types';
import { getTodayLocalDate, getTzOffsetMinutes } from './format';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data && typeof data.error === 'string') {
        message = data.error;
      }
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export async function downloadFileFromUrl(url: string, fallbackFilename: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    let msg = `Download failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.error) msg = err.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : fallbackFilename;

  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
  return filename;
}

export const api = {
  // Dashboard
  getDashboard: (today = getTodayLocalDate()) =>
    request<DashboardPayload>(`/api/dashboard?today=${encodeURIComponent(today)}`),

  // Timer
  getTimerState: () => request<{ active_timer: ActiveTimerState | null }>('/api/timer/state'),
  startTimer: (payload: { subject_id: number; chapter: string; activity_type: string; remarks: string }) =>
    request<{ active_timer: ActiveTimerState }>('/api/timer/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  pauseTimer: () =>
    request<{ active_timer: ActiveTimerState }>('/api/timer/pause', { method: 'POST' }),
  resumeTimer: () =>
    request<{ active_timer: ActiveTimerState }>('/api/timer/resume', { method: 'POST' }),
  updateTimerMeta: (payload: Partial<{ subject_id: number; chapter: string; activity_type: string; remarks: string }>) =>
    request<{ active_timer: ActiveTimerState }>('/api/timer/meta', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  stopTimer: (payload?: { chapter?: string; remarks?: string }) =>
    request<{ saved_sessions: StudySession[]; split_across_midnight: boolean }>('/api/timer/stop', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        tz_offset_minutes: getTzOffsetMinutes(),
      }),
    }),
  discardTimer: () => request<{ ok: boolean }>('/api/timer/discard', { method: 'POST' }),

  // Sessions
  getSessions: (params?: { from?: string; to?: string; subjectId?: number; activityType?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.subjectId) qs.set('subjectId', String(params.subjectId));
    if (params?.activityType) qs.set('activityType', params.activityType);
    if (params?.search) qs.set('search', params.search);
    return request<{ sessions: StudySession[] }>(`/api/sessions?${qs.toString()}`);
  },
  createSession: (payload: {
    subject_id: number;
    chapter: string;
    activity_type: string;
    start_time: string;
    end_time: string;
    paused_seconds: number;
    remarks: string;
  }) =>
    request<{ ids: number[]; split_across_midnight: boolean }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ ...payload, tz_offset_minutes: getTzOffsetMinutes() }),
    }),
  updateSession: (
    id: number,
    payload: Partial<{
      study_date: string;
      subject_id: number;
      chapter: string;
      activity_type: string;
      start_time: string;
      end_time: string;
      paused_seconds: number;
      remarks: string;
    }>
  ) =>
    request<{ session: StudySession }>(`/api/sessions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteSession: (id: number) =>
    request<{ ok: boolean }>(`/api/sessions/${id}`, { method: 'DELETE' }),

  // History & Daily Remarks
  getHistory: (params?: { from?: string; to?: string; subjectId?: number; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.subjectId) qs.set('subjectId', String(params.subjectId));
    if (params?.search) qs.set('search', params.search);
    return request<{ history: DailySummaryRecord[] }>(`/api/history?${qs.toString()}`);
  },
  getDayDetail: (date: string) => request<DayDetailPayload>(`/api/day/${encodeURIComponent(date)}`),
  saveRemarks: (date: string, payload: Omit<DailyRemarksRecord, 'study_date' | 'updated_at'>) =>
    request<{ remarks: DailyRemarksRecord }>(`/api/remarks/${encodeURIComponent(date)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Calendar Heatmap
  getCalendarYear: (year: number, today = getTodayLocalDate()) =>
    request<CalendarYearResponse>(`/api/calendar/${year}?today=${encodeURIComponent(today)}`),

  // Subjects
  getSubjects: (today = getTodayLocalDate()) =>
    request<{ subjects: SubjectWithProgress[] }>(`/api/subjects?today=${encodeURIComponent(today)}`),
  updateSubject: (
    id: number,
    payload: Partial<{
      code: string;
      name: string;
      color: string;
      chapters: string[];
      planned_lecture_hours: number;
      completed_lecture_hours_manual: number;
      planned_self_study_hours: number;
      planned_revision_hours: number;
      target_completion_date: string | null;
      total_chapters: number;
      completed_chapters: number;
      prep_status: string;
    }>
  ) =>
    request<{ subject: SubjectWithProgress }>(`/api/subjects/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...payload, today: getTodayLocalDate() }),
    }),

  // Daily Tasks
  getTasks: (params?: {
    date?: string;
    from?: string;
    to?: string;
    subjectId?: number;
    status?: string;
    category?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set('date', params.date);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.subjectId) qs.set('subjectId', String(params.subjectId));
    if (params?.status) qs.set('status', params.status);
    if (params?.category) qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    return request<{ tasks: DailyTask[] }>(`/api/tasks?${qs.toString()}`);
  },
  createTask: (payload: {
    subject_id: number;
    chapter: string;
    category: string;
    description: string;
    planned_date: string;
    status?: string;
    remarks?: string;
  }) =>
    request<{ task: DailyTask }>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTask: (
    id: number,
    payload: Partial<{
      subject_id: number;
      chapter: string;
      category: string;
      description: string;
      planned_date: string;
      status: string;
      completed_date: string | null;
      remarks: string;
    }>
  ) =>
    request<{ task: DailyTask }>(`/api/tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteTask: (id: number) => request<{ ok: boolean }>(`/api/tasks/${id}`, { method: 'DELETE' }),
  carryForwardTasks: (targetDate = getTodayLocalDate()) =>
    request<{ carried_count: number; target_date: string }>('/api/tasks/carry-forward', {
      method: 'POST',
      body: JSON.stringify({ target_date: targetDate }),
    }),

  // Learning Journal
  getJournal: (params?: { from?: string; to?: string; subjectId?: number; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.subjectId) qs.set('subjectId', String(params.subjectId));
    if (params?.search) qs.set('search', params.search);
    return request<{ entries: LearningJournalEntry[] }>(`/api/journal?${qs.toString()}`);
  },
  createJournal: (payload: {
    entry_date: string;
    subject_id: number | null;
    topics_covered: string;
    key_learnings: string;
    achievements: string;
    challenges_faced: string;
    tomorrows_priorities: string;
  }) =>
    request<{ entry: LearningJournalEntry }>('/api/journal', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateJournal: (
    id: number,
    payload: Partial<{
      entry_date: string;
      subject_id: number | null;
      topics_covered: string;
      key_learnings: string;
      achievements: string;
      challenges_faced: string;
      tomorrows_priorities: string;
    }>
  ) =>
    request<{ entry: LearningJournalEntry }>(`/api/journal/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteJournal: (id: number) => request<{ ok: boolean }>(`/api/journal/${id}`, { method: 'DELETE' }),

  // Analytics
  getAnalytics: (params: { from: string; to: string; subjectId?: number }) => {
    const qs = new URLSearchParams({ from: params.from, to: params.to });
    if (params.subjectId) qs.set('subjectId', String(params.subjectId));
    return request<AnalyticsPayload>(`/api/analytics?${qs.toString()}`);
  },

  // Settings
  getSettings: () => request<{ settings: AppSettings }>('/api/settings'),
  updateSettings: (payload: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Backup & Restore
  getBackupHistory: () => request<{ history: BackupHistoryItem[] }>('/api/backup/history'),
  restoreJsonBackup: (jsonData: unknown) =>
    request<{ ok: boolean; restored_tables: Record<string, number> }>('/api/restore/json', {
      method: 'POST',
      body: JSON.stringify(jsonData),
    }),
  restoreSqliteBackup: async (file: File) => {
    const buf = await file.arrayBuffer();
    const res = await fetch('/api/restore/sqlite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: buf,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'SQLite restore failed' }));
      throw new Error(err.error || 'SQLite restore failed');
    }
    return res.json() as Promise<{ ok: boolean; message: string }>;
  },
};
