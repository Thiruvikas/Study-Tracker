export type ActivityType =
  | 'Recorded Lecture'
  | 'Self-study'
  | 'Revision'
  | 'Question Practice'
  | 'Mock Test'
  | 'Other'
  | string;

export type TaskCategory =
  | 'Recorded lectures completed'
  | 'Chapters completed'
  | 'Topics covered'
  | 'Revision completed'
  | 'MCQs solved'
  | 'Descriptive questions practised'
  | 'Mock examinations attempted'
  | 'RTP/MTP questions practised'
  | 'Amendments covered'
  | 'Other academic activities';

export type TaskStatus = 'Not Started' | 'In Progress' | 'Completed';

export type PrepStatus = 'Not Started' | 'In Progress' | 'Revision Phase' | 'Completed';

export interface SubjectWithProgress {
  id: number;
  code: string;
  name: string;
  color: string;
  display_order: number;
  is_active: number;
  chapters: string[];
  planned_lecture_hours: number;
  completed_lecture_hours_manual: number;
  planned_self_study_hours: number;
  planned_revision_hours: number;
  target_completion_date: string | null;
  total_chapters: number;
  completed_chapters: number;
  prep_status: PrepStatus;
  // Dynamically computed from study_sessions
  logged_lecture_hours: number;
  logged_self_study_hours: number;
  logged_revision_hours: number;
  logged_question_hours: number;
  logged_mock_hours: number;
  logged_other_hours: number;
  total_actual_hours: number;
  completed_lecture_hours_total: number;
  remaining_lecture_hours: number;
  lecture_completion_pct: number;
  chapter_completion_pct: number;
  planned_total_hours: number;
  overall_completion_pct: number;
  today_hours: number;
  week_hours: number;
  share_of_total_pct: number;
  needs_attention: boolean;
}

export interface StudySession {
  id: number;
  study_date: string; // YYYY-MM-DD
  subject_id: number;
  subject_code?: string;
  subject_name?: string;
  subject_color?: string;
  chapter: string;
  activity_type: ActivityType;
  start_time: string; // ISO string
  end_time: string; // ISO string
  paused_seconds: number;
  actual_seconds: number;
  remarks: string;
  created_at: string;
  updated_at: string;
}

export interface ActiveTimerState {
  active: boolean;
  subject_id: number;
  subject_code?: string;
  subject_name?: string;
  chapter: string;
  activity_type: ActivityType;
  remarks: string;
  started_at: string; // ISO
  status: 'running' | 'paused';
  paused_at: string | null;
  accumulated_paused_seconds: number;
  server_now: string;
}

export interface DailySummaryRecord {
  study_date: string;
  day_of_week: string;
  target_hours: number;
  actual_seconds: number;
  actual_hours: number;
  remaining_hours: number;
  achievement_pct: number;
  session_count: number;
  is_productive: boolean;
  status: 'Target Exceeded' | 'Target Achieved' | 'Productive' | 'Below Target' | 'No Study';
  subject_distribution: Array<{
    subject_id: number;
    subject_code: string;
    subject_name: string;
    color: string;
    hours: number;
  }>;
  remarks: DailyRemarksRecord | null;
}

export interface DailyRemarksRecord {
  study_date: string;
  general_observations: string;
  reduced_productivity_reasons: string;
  distractions: string;
  personal_reflections: string;
  areas_for_improvement: string;
  important_events: string;
  updated_at: string;
}

export interface DailyTask {
  id: number;
  subject_id: number;
  subject_code?: string;
  subject_name?: string;
  subject_color?: string;
  chapter: string;
  category: TaskCategory;
  description: string;
  planned_date: string; // YYYY-MM-DD
  status: TaskStatus;
  completed_date: string | null;
  remarks: string;
  carried_from_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface LearningJournalEntry {
  id: number;
  entry_date: string;
  subject_id: number | null;
  subject_code?: string | null;
  subject_name?: string | null;
  subject_color?: string | null;
  topics_covered: string;
  key_learnings: string;
  achievements: string;
  challenges_faced: string;
  tomorrows_priorities: string;
  created_at: string;
  updated_at: string;
}

export interface HeatmapThresholds {
  low_max: number;      // e.g. 4  (< 4h: Light)
  moderate_max: number; // e.g. 8  (4–8h: Moderate)
  high_max: number;     // e.g. 12 (8–12h: High)
  very_high_max: number;// e.g. 14 (12–14h: Very high; >= 14h: Target exceeded)
}

export interface AppSettings {
  daily_target_hours: number;
  weekly_target_hours: number;
  min_productive_hours: number;
  activity_categories: string[];
  heatmap_thresholds: HeatmapThresholds;
  date_format: 'DD-MM-YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY' | 'DD MMM YYYY';
  time_format: '12h' | '24h';
  week_start_day: 'Monday' | 'Sunday';
  theme: 'light' | 'dark';
  timer_sound_enabled: boolean;
  timer_hourly_reminder: boolean;
}

export interface StreakMetrics {
  current_streak: number;
  longest_streak: number;
  total_productive_days: number;
  monthly_consistency_pct: number;
  target_achieved_days: number;
  target_exceeded_days: number;
  total_study_days: number;
}

export interface CalendarDayCell {
  date: string;
  hours: number;
  sessions: number;
  target_hours: number;
  intensity: 0 | 1 | 2 | 3 | 4 | 5;
  is_productive: boolean;
  has_remarks: boolean;
  has_journal: boolean;
  tasks_completed: number;
}

export interface CalendarYearResponse {
  year: number;
  days: CalendarDayCell[];
  streaks: StreakMetrics;
  thresholds: HeatmapThresholds;
}

export interface DayDetailPayload {
  date: string;
  summary: DailySummaryRecord;
  sessions: StudySession[];
  remarks: DailyRemarksRecord | null;
  tasks: DailyTask[];
  journal: LearningJournalEntry[];
}

export interface DashboardPayload {
  today_date: string;
  today_hours: number;
  daily_target_hours: number;
  remaining_hours: number;
  achievement_pct: number;
  completed_sessions_today: number;
  current_streak: number;
  longest_streak: number;
  month_total_hours: number;
  today_sessions: StudySession[];
  today_tasks: DailyTask[];
  subjects: SubjectWithProgress[];
  active_timer: ActiveTimerState | null;
}

export interface AnalyticsPayload {
  from: string;
  to: string;
  subject_id: number | null;
  daily: {
    target_hours: number;
    series: Array<{
      date: string;
      actual_hours: number;
      target_hours: number;
      sessions: number;
      tasks_total: number;
      tasks_completed: number;
      task_completion_pct: number;
    }>;
    hourly_distribution: Array<{
      hour: number;
      label: string;
      hours: number;
    }>;
    subject_distribution: Array<{
      subject_id: number;
      code: string;
      name: string;
      color: string;
      hours: number;
      pct: number;
    }>;
  };
  weekly: {
    current_week_hours: number;
    previous_week_hours: number;
    week_delta_pct: number | null;
    avg_daily_hours: number;
    weekly_target_hours: number;
    weekly_achievement_pct: number;
    highest_day: { date: string; hours: number } | null;
    lowest_day: { date: string; hours: number } | null;
    series: Array<{
      week_label: string;
      week_start: string;
      total_hours: number;
      avg_daily_hours: number;
      target_hours: number;
      achievement_pct: number;
      productive_days: number;
    }>;
    subject_allocation: Array<{
      code: string;
      name: string;
      color: string;
      hours: number;
    }>;
  };
  monthly: {
    current_month_hours: number;
    previous_month_hours: number;
    month_delta_pct: number | null;
    avg_daily_hours: number;
    total_productive_days: number;
    consistency_pct: number;
    target_achieved_days: number;
    longest_session_hours: number;
    longest_session_subject: string | null;
    series: Array<{
      month: string;
      total_hours: number;
      avg_daily_hours: number;
      productive_days: number;
      target_achieved_days: number;
      consistency_pct: number;
    }>;
    subject_allocation: Array<{
      code: string;
      name: string;
      color: string;
      hours: number;
    }>;
  };
  subjects: Array<{
    subject_id: number;
    code: string;
    name: string;
    color: string;
    lecture_hours: number;
    self_study_hours: number;
    revision_hours: number;
    practice_hours: number;
    total_hours: number;
    planned_hours: number;
    completion_pct: number;
  }>;
  subject_trends: Array<Record<string, string | number>>;
}

export interface BackupHistoryItem {
  id: number;
  backup_type: 'xlsx' | 'csv' | 'sqlite' | 'json';
  filename: string;
  size_bytes: number;
  created_at: string;
}

export type ModuleId =
  | 'dashboard'
  | 'timer'
  | 'history'
  | 'subjects'
  | 'tasks'
  | 'journal'
  | 'calendar'
  | 'analytics'
  | 'export'
  | 'settings';
