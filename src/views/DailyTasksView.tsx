import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRightCircle, Check, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type {
  AppSettings,
  DailyTask,
  SubjectWithProgress,
  TaskCategory,
  TaskStatus,
} from '../shared/types';
import { api } from '../lib/api';
import { formatDateDisplay, getTodayLocalDate } from '../lib/format';
import { ConfirmDialog, Modal } from '../components/ui/Modal';

interface DailyTasksViewProps {
  subjects: SubjectWithProgress[];
  settings: AppSettings;
  onGlobalRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const TASK_CATEGORIES: TaskCategory[] = [
  'Recorded lectures completed',
  'Chapters completed',
  'Topics covered',
  'Revision completed',
  'MCQs solved',
  'Descriptive questions practised',
  'Mock examinations attempted',
  'RTP/MTP questions practised',
  'Amendments covered',
  'Other academic activities',
];

const TASK_STATUSES: TaskStatus[] = ['Not Started', 'In Progress', 'Completed'];

export function DailyTasksView({
  subjects,
  settings,
  onGlobalRefresh,
  onNotify,
}: DailyTasksViewProps) {
  const today = getTodayLocalDate();
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'checklist' | 'all'>('checklist');
  const [selectedDate, setSelectedDate] = useState(today);
  const [filterSubject, setFilterSubject] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [search, setSearch] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<DailyTask | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DailyTask | null>(null);

  // Form state
  const [formSubjectId, setFormSubjectId] = useState<number>(subjects[0]?.id || 1);
  const [formChapter, setFormChapter] = useState('');
  const [formCategory, setFormCategory] = useState<TaskCategory>(TASK_CATEGORIES[0]);
  const [formDescription, setFormDescription] = useState('');
  const [formPlannedDate, setFormPlannedDate] = useState(today);
  const [formStatus, setFormStatus] = useState<TaskStatus>('Not Started');
  const [formRemarks, setFormRemarks] = useState('');
  const [saving, setSaving] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTasks();
      setTasks(res.tasks);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load tasks.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const openCreateModal = () => {
    setEditingTask(null);
    setFormSubjectId(subjects[0]?.id || 1);
    setFormChapter('');
    setFormCategory(TASK_CATEGORIES[0]);
    setFormDescription('');
    setFormPlannedDate(viewMode === 'checklist' ? selectedDate : today);
    setFormStatus('Not Started');
    setFormRemarks('');
    setModalOpen(true);
  };

  const openEditModal = (t: DailyTask) => {
    setEditingTask(t);
    setFormSubjectId(t.subject_id);
    setFormChapter(t.chapter || '');
    setFormCategory(t.category);
    setFormDescription(t.description);
    setFormPlannedDate(t.planned_date);
    setFormStatus(t.status);
    setFormRemarks(t.remarks || '');
    setModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDescription.trim()) {
      onNotify('Please enter a task description.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingTask) {
        await api.updateTask(editingTask.id, {
          subject_id: formSubjectId,
          chapter: formChapter,
          category: formCategory,
          description: formDescription,
          planned_date: formPlannedDate,
          status: formStatus,
          completed_date: formStatus === 'Completed' ? today : null,
          remarks: formRemarks,
        });
        onNotify('Task updated.', 'success');
      } else {
        await api.createTask({
          subject_id: formSubjectId,
          chapter: formChapter,
          category: formCategory,
          description: formDescription,
          planned_date: formPlannedDate,
          status: formStatus,
          remarks: formRemarks,
        });
        onNotify('Academic task added.', 'success');
      }
      setModalOpen(false);
      await loadTasks();
      onGlobalRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save task.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDone = async (t: DailyTask) => {
    const nextStatus: TaskStatus = t.status === 'Completed' ? 'Not Started' : 'Completed';
    try {
      await api.updateTask(t.id, {
        status: nextStatus,
        completed_date: nextStatus === 'Completed' ? today : null,
      });
      await loadTasks();
      onGlobalRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update task.', 'error');
    }
  };

  const handleStatusChange = async (t: DailyTask, nextStatus: TaskStatus) => {
    try {
      await api.updateTask(t.id, {
        status: nextStatus,
        completed_date: nextStatus === 'Completed' ? today : null,
      });
      await loadTasks();
      onGlobalRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  };

  const handleCarryForward = async () => {
    try {
      const res = await api.carryForwardTasks(selectedDate);
      if (res.carried_count === 0) {
        onNotify('No overdue unfinished tasks to carry forward.', 'info');
      } else {
        onNotify(
          `Carried forward ${res.carried_count} unfinished task${res.carried_count === 1 ? '' : 's'} to ${formatDateDisplay(res.target_date, settings.date_format)}.`,
          'success'
        );
        await loadTasks();
        onGlobalRefresh();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to carry forward tasks.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteTask(deleteTarget.id);
      setDeleteTarget(null);
      onNotify('Task deleted.', 'info');
      await loadTasks();
      onGlobalRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete task.', 'error');
    }
  };

  // Metrics
  const metrics = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === 'Completed').length;
    const pending = tasks.filter((t) => t.status !== 'Completed').length;
    const overdue = tasks.filter((t) => t.status !== 'Completed' && t.planned_date < today).length;
    const dayTasks = tasks.filter((t) => t.planned_date === selectedDate);
    const dayDone = dayTasks.filter((t) => t.status === 'Completed').length;
    const dayPct = dayTasks.length > 0 ? Math.round((dayDone / dayTasks.length) * 100) : 0;

    const bySubject = subjects.map((s) => {
      const subTasks = tasks.filter((t) => t.subject_id === s.id);
      const subDone = subTasks.filter((t) => t.status === 'Completed').length;
      return {
        id: s.id,
        code: s.code,
        color: s.color,
        total: subTasks.length,
        completed: subDone,
        pct: subTasks.length > 0 ? Math.round((subDone / subTasks.length) * 100) : 0,
      };
    });

    return { total, completed, pending, overdue, dayPct, dayCount: dayTasks.length, dayDone, bySubject };
  }, [tasks, today, selectedDate, subjects]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (viewMode === 'checklist' && t.planned_date !== selectedDate) return false;
      if (filterSubject && t.subject_id !== Number(filterSubject)) return false;
      if (filterStatus && t.status !== filterStatus) return false;
      if (filterCategory && t.category !== filterCategory) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${t.description} ${t.chapter} ${t.category} ${t.remarks} ${t.subject_code || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, viewMode, selectedDate, filterSubject, filterStatus, filterCategory, search]);

  return (
    <div className="space-y-6">
      {/* KPI & Subject-wise Completion Strip */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Assigned</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {metrics.total}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Completed</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
              {metrics.completed}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Pending</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-amber-700 dark:text-amber-400">
              {metrics.pending}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Overdue</div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-red-700 dark:text-red-400">
              {metrics.overdue}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Selected Day Rate ({formatDateDisplay(selectedDate, settings.date_format)})
            </div>
            <div className="mt-1 font-mono-tabular text-2xl font-semibold text-blue-700 dark:text-blue-400">
              {metrics.dayPct}%
            </div>
          </div>
        </div>

        {/* Subject-wise completion progress strip */}
        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3 lg:grid-cols-6 dark:border-slate-800">
          {metrics.bySubject.map((s) => (
            <div key={s.id}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">{s.code}</span>
                <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                  {s.completed}/{s.total} ({s.pct}%)
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="h-full rounded-full" style={{ width: `${s.pct}%`, backgroundColor: s.color }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Main Task Board */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('checklist')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'checklist'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Daily Checklist
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'all'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                All Scheduled Tasks
              </button>
            </div>

            {viewMode === 'checklist' && (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {metrics.overdue > 0 && (
              <button
                type="button"
                onClick={handleCarryForward}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 whitespace-nowrap shrink-0"
              >
                <ArrowRightCircle className="h-3.5 w-3.5" />
                Carry Forward Overdue ({metrics.overdue})
              </button>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New Academic Task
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
              placeholder="Search task, chapter, remarks..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>

          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">All Task Categories</option>
            {TASK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">All Statuses</option>
            {TASK_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        {/* Task List */}
        {loading ? (
          <div className="mt-5 space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {viewMode === 'checklist'
                ? `No tasks scheduled for ${formatDateDisplay(selectedDate, settings.date_format)}.`
                : 'No academic tasks match the selected filters.'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Create tasks in advance for lectures, chapters, MCQs, RTP/MTP practice, or mock exams.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredTasks.map((t) => {
              const done = t.status === 'Completed';
              const isOverdue = !done && t.planned_date < today;
              return (
                <div
                  key={t.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleToggleDone(t)}
                      aria-label={done ? 'Mark incomplete' : 'Mark completed'}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                        done
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 bg-white hover:border-blue-600 dark:border-slate-600 dark:bg-slate-950'
                      }`}
                    >
                      {done && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </button>

                    <div className="min-w-0">
                      <div
                        className={`text-sm font-medium ${
                          done
                            ? 'text-slate-400 line-through dark:text-slate-500'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {t.description}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{t.subject_code}</span>
                        <span aria-hidden="true">·</span>
                        <span>{t.category}</span>
                        {t.chapter && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{t.chapter}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className={isOverdue ? 'font-semibold text-red-600 dark:text-red-400' : ''}>
                          Planned: {formatDateDisplay(t.planned_date, settings.date_format)}
                          {isOverdue ? ' (Overdue)' : ''}
                        </span>
                        {t.carried_from_date && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Carried from {formatDateDisplay(t.carried_from_date, settings.date_format)}</span>
                          </>
                        )}
                        {t.completed_date && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 dark:text-emerald-400">
                              Completed {formatDateDisplay(t.completed_date, settings.date_format)}
                            </span>
                          </>
                        )}
                      </div>
                      {t.remarks && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.remarks}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <select
                      value={t.status}
                      onChange={(e) => handleStatusChange(t, e.target.value as TaskStatus)}
                      aria-label="Task status"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                    >
                      {TASK_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => openEditModal(t)}
                      aria-label="Edit task"
                      className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(t)}
                      aria-label="Delete task"
                      className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add / Edit Task Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTask ? 'Edit Academic Task' : 'Create Academic Task'}
        subtitle="Track concrete academic deliverables alongside study hours."
      >
        <form onSubmit={handleSaveTask} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Task Description</label>
            <input
              type="text"
              required
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="e.g. Solve 25 RTP/MTP questions on Ind AS 116 Leases"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Subject</label>
              <select
                value={formSubjectId}
                onChange={(e) => setFormSubjectId(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Task Category</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as TaskCategory)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {TASK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Chapter / Topic</label>
              <input
                type="text"
                value={formChapter}
                onChange={(e) => setFormChapter(e.target.value)}
                placeholder="Optional chapter reference"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Planned Completion Date
              </label>
              <input
                type="date"
                required
                value={formPlannedDate}
                onChange={(e) => setFormPlannedDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Status</label>
            <select
              value={formStatus}
              onChange={(e) => setFormStatus(e.target.value as TaskStatus)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {TASK_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Remarks</label>
            <textarea
              rows={2}
              value={formRemarks}
              onChange={(e) => setFormRemarks(e.target.value)}
              placeholder="Optional accuracy score, question numbers, or follow-up note"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              {saving ? 'Saving...' : editingTask ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Academic Task?"
        message={deleteTarget ? `Delete "${deleteTarget.description}"?` : ''}
        confirmLabel="Delete Task"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
