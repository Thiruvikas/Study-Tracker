import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Database, Download, FileSpreadsheet, FileText, HardDriveUpload } from 'lucide-react';
import type { AppSettings, BackupHistoryItem, SubjectWithProgress } from '../shared/types';
import { api, downloadFileFromUrl } from '../lib/api';
import { formatBytes, getTodayLocalDate, shiftLocalDate } from '../lib/format';
import { ConfirmDialog } from '../components/ui/Modal';

interface ExportDataViewProps {
  subjects: SubjectWithProgress[];
  settings: AppSettings;
  onRestored: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const EXPORT_MODULES = [
  {
    type: 'complete',
    title: 'Complete Study Workbook (All 8 Sheets)',
    desc: 'Daily Summary, Study Session Logs, Subject Summary, Daily Tasks, Learning Journal, Daily Remarks, Weekly & Monthly Analytics.',
  },
  {
    type: 'daily_summaries',
    title: 'Daily Study Summaries',
    desc: 'Day-wise targets, actual hours, achievement %, sessions count, productive status, and remarks.',
  },
  {
    type: 'sessions',
    title: 'Individual Study Session Logs',
    desc: 'Every session with subject, chapter, activity type, start/end timestamps, paused excluded, and net study duration.',
  },
  {
    type: 'subjects',
    title: 'CA Final Subject-wise Performance',
    desc: 'Planned vs completed lectures, remaining lecture hours, self-study, revision hours, and completion %.',
  },
  {
    type: 'tasks',
    title: 'Daily Completion Tracker (Tasks)',
    desc: 'All academic tasks, categories, planned dates, status, completion dates, and remarks.',
  },
  {
    type: 'journal',
    title: 'Learning Journal & Achievements',
    desc: 'Topics covered, key learnings, achievements, challenges faced, and tomorrow priorities with full text preserved.',
  },
  {
    type: 'remarks',
    title: 'Daily Study Remarks',
    desc: 'General observations, productivity bottlenecks, distractions, personal reflections, and areas for improvement.',
  },
  {
    type: 'weekly',
    title: 'Weekly Analytics Report',
    desc: 'Week-by-week total hours, daily average, weekly target achievement %, and productive day counts.',
  },
  {
    type: 'monthly',
    title: 'Monthly Analytics Report',
    desc: 'Month-by-month total hours, daily average, productive days, target-achieved days, and consistency %.',
  },
  {
    type: 'database_tables',
    title: 'Complete Application Database Workbook',
    desc: 'All 8 analytical worksheets plus full Application Settings and study target configuration.',
  },
] as const;

export function ExportDataView({
  subjects,
  settings,
  onRestored,
  onNotify,
}: ExportDataViewProps) {
  const today = getTodayLocalDate();
  const [scope, setScope] = useState<'all' | 'filtered'>('all');
  const [fromDate, setFromDate] = useState(() => shiftLocalDate(today, -29));
  const [toDate, setToDate] = useState(today);
  const [subjectId, setSubjectId] = useState('');
  const [activityType, setActivityType] = useState('');
  const [periodPreset, setPeriodPreset] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [history, setHistory] = useState<BackupHistoryItem[]>([]);

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const sqliteInputRef = useRef<HTMLInputElement>(null);
  const [pendingRestore, setPendingRestore] = useState<{ kind: 'json' | 'sqlite'; file: File } | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await api.getBackupHistory();
      setHistory(res.history);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const applyPeriod = (p: 'daily' | 'weekly' | 'monthly') => {
    setPeriodPreset(p);
    setScope('filtered');
    setToDate(today);
    if (p === 'daily') setFromDate(today);
    else if (p === 'weekly') setFromDate(shiftLocalDate(today, -6));
    else setFromDate(shiftLocalDate(today, -29));
  };

  const buildQueryString = (type: string) => {
    const qs = new URLSearchParams({
      type,
      scope,
      today,
    });
    if (scope === 'filtered') {
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      if (subjectId) qs.set('subjectId', subjectId);
      if (activityType) qs.set('activityType', activityType);
    }
    return qs.toString();
  };

  const handleExport = async (type: string, format: 'xlsx' | 'csv') => {
    const key = `${type}-${format}`;
    setBusyKey(key);
    try {
      const url = `/api/export/${format}?${buildQueryString(type)}`;
      const filename = await downloadFileFromUrl(url, `ca_final_${type}_${today}.${format}`);
      onNotify(`Downloaded ${filename}`, 'success');
      loadHistory();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBackupDownload = async (kind: 'sqlite' | 'json') => {
    setBusyKey(`backup-${kind}`);
    try {
      const url = `/api/backup/${kind}`;
      const filename = await downloadFileFromUrl(
        url,
        kind === 'sqlite' ? `ca_final_database_${today}.db` : `ca_final_backup_${today}.json`
      );
      onNotify(`Created backup: ${filename}`, 'success');
      loadHistory();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup download failed.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestore) return;
    const { kind, file } = pendingRestore;
    setPendingRestore(null);
    setBusyKey(`restore-${kind}`);
    try {
      if (kind === 'json') {
        const text = await file.text();
        const parsed = JSON.parse(text);
        await api.restoreJsonBackup(parsed);
        onNotify('JSON backup restored successfully. All metrics recalculated.', 'success');
      } else {
        await api.restoreSqliteBackup(file);
        onNotify('SQLite database restored successfully.', 'success');
      }
      onRestored();
      loadHistory();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore failed.', 'error');
    } finally {
      setBusyKey(null);
      if (jsonInputRef.current) jsonInputRef.current.value = '';
      if (sqliteInputRef.current) sqliteInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Primary Hero Export Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Excel Export &amp; Data Management
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
              Generate presentation-ready multi-sheet <span className="font-mono-tabular">.xlsx</span> workbooks directly from your live SQLite database with frozen headers, auto-filters, fitted widths, conditional performance formatting, and preserved multi-line journal entries.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleExport('complete', 'xlsx')}
              disabled={busyKey !== null}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {busyKey === 'complete-xlsx' ? 'Generating Workbook...' : 'Export to Excel (.xlsx)'}
            </button>
          </div>
        </div>

        {/* Customised Extraction Scope & Filters */}
        <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  scope === 'all'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Export All Available Records
              </button>
              <button
                type="button"
                onClick={() => setScope('filtered')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  scope === 'filtered'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Customised Selection
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Quick Period:</span>
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => applyPeriod(p)}
                  className={`rounded-md border px-2.5 py-1 capitalize transition-colors ${
                    scope === 'filtered' && periodPreset === p
                      ? 'border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {scope === 'filtered' && (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">Specific Subject</label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="">All Subjects</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">Activity Type</label>
                <select
                  value={activityType}
                  onChange={(e) => setActivityType(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="">All Activity Types</option>
                  {settings.activity_categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* All 10 Export Options Grid */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Targeted Excel (.xlsx) &amp; CSV Extractions
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Every option exports actual recorded database entries matching your active scope ({scope === 'all' ? 'All Records' : `${fromDate} to ${toDate}`})
          </p>
        </div>

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
          {EXPORT_MODULES.map((item, idx) => (
            <div
              key={item.type}
              className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {String(idx + 1).padStart(2, '0')}. {item.title}
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleExport(item.type, 'xlsx')}
                  disabled={busyKey !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {busyKey === `${item.type}-xlsx` ? 'Exporting...' : '.xlsx'}
                </button>
                <button
                  type="button"
                  onClick={() => handleExport(item.type, 'csv')}
                  disabled={busyKey !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                >
                  <FileText className="h-3.5 w-3.5" />
                  {busyKey === `${item.type}-csv` ? 'Exporting...' : '.csv'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Database Backup & Restore */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <Database className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Full Application Backup &amp; Recovery
            </h3>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Use Excel exports for reporting and analysis. Use SQLite (<span className="font-mono-tabular">.db</span>) or JSON (<span className="font-mono-tabular">.json</span>) backups for complete disaster recovery or migrating your records to another computer.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleBackupDownload('sqlite')}
              disabled={busyKey !== null}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              <Download className="h-3.5 w-3.5" />
              Download SQLite (.db)
            </button>
            <button
              type="button"
              onClick={() => handleBackupDownload('json')}
              disabled={busyKey !== null}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              Download JSON Backup
            </button>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">Restore from Backup</div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Restoring replaces current records with the validated backup file and recomputes all summaries.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <input
                ref={sqliteInputRef}
                type="file"
                accept=".db,.sqlite,.sqlite3"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPendingRestore({ kind: 'sqlite', file: f });
                }}
              />
              <button
                type="button"
                onClick={() => sqliteInputRef.current?.click()}
                disabled={busyKey !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <HardDriveUpload className="h-3.5 w-3.5" />
                Restore SQLite (.db)
              </button>

              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPendingRestore({ kind: 'json', file: f });
                }}
              />
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                disabled={busyKey !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <HardDriveUpload className="h-3.5 w-3.5" />
                Restore JSON (.json)
              </button>
            </div>
          </div>
        </section>

        {/* Backup & Export Log */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Backup &amp; Export History
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Audit log of generated Excel workbooks, CSV exports, and database backups
            </p>
          </div>

          {history.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No exports or backups have been created yet.
            </div>
          ) : (
            <div className="mt-3 max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
              {history.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                      {item.filename}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.backup_type.toUpperCase()} · {formatBytes(item.size_bytes)} · {item.created_at} UTC
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title="Restore Application Database?"
        message={
          pendingRestore
            ? `Are you sure you want to restore from "${pendingRestore.file.name}"? This will replace your current local records with the contents of this backup file.`
            : ''
        }
        confirmLabel="Restore Backup"
        destructive
        onConfirm={confirmRestore}
        onCancel={() => {
          setPendingRestore(null);
          if (jsonInputRef.current) jsonInputRef.current.value = '';
          if (sqliteInputRef.current) sqliteInputRef.current.value = '';
        }}
      />
    </div>
  );
}
