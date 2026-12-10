import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { AppSettings, LearningJournalEntry, SubjectWithProgress } from '../shared/types';
import { api } from '../lib/api';
import { formatDateDisplay, getTodayLocalDate } from '../lib/format';
import { ConfirmDialog } from '../components/ui/Modal';

interface LearningJournalViewProps {
  subjects: SubjectWithProgress[];
  settings: AppSettings;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

/**
 * Safe React Markdown renderer (no raw HTML injection):
 * supports headings (# / ##), bullet lines (- / *), bold (**text**), and inline code (`code`).
 */
function SafeMarkdown({ text }: { text: string }) {
  if (!text.trim()) return <span className="text-slate-400">Not recorded.</span>;

  const renderInline = (line: string) => {
    const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return tokens.map((tok, idx) => {
      if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
        return (
          <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-100">
            {tok.slice(2, -2)}
          </strong>
        );
      }
      if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
        return (
          <code
            key={idx}
            className="rounded bg-slate-100 px-1 py-0.5 font-mono-tabular text-[12px] text-slate-800 dark:bg-slate-800 dark:text-slate-200"
          >
            {tok.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={idx}>{tok}</React.Fragment>;
    });
  };

  const lines = text.split('\n');
  return (
    <div className="space-y-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1.5" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={i} className="pt-1 text-xs font-bold text-slate-900 dark:text-slate-100">
              {renderInline(trimmed.slice(4))}
            </h4>
          );
        }
        if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
          return (
            <h4 key={i} className="pt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {renderInline(trimmed.replace(/^#+\s+/, ''))}
            </h4>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={i} className="flex gap-2 pl-2">
              <span className="text-slate-400">•</span>
              <span>{renderInline(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

export function LearningJournalView({ subjects, settings, onNotify }: LearningJournalViewProps) {
  const today = getTodayLocalDate();
  const [entries, setEntries] = useState<LearningJournalEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [filterSubject, setFilterSubject] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Editor state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [entryDate, setEntryDate] = useState(today);
  const [subjectId, setSubjectId] = useState<string>('');
  const [topicsCovered, setTopicsCovered] = useState('');
  const [keyLearnings, setKeyLearnings] = useState('');
  const [achievements, setAchievements] = useState('');
  const [challengesFaced, setChallengesFaced] = useState('');
  const [tomorrowsPriorities, setTomorrowsPriorities] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LearningJournalEntry | null>(null);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getJournal({
        from: fromDate || undefined,
        to: toDate || undefined,
        subjectId: filterSubject ? Number(filterSubject) : undefined,
        search: search || undefined,
      });
      setEntries(res.entries);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load journal entries.', 'error');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, filterSubject, search, onNotify]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  const resetEditor = () => {
    setEditingId(null);
    setEntryDate(today);
    setSubjectId('');
    setTopicsCovered('');
    setKeyLearnings('');
    setAchievements('');
    setChallengesFaced('');
    setTomorrowsPriorities('');
    setPreviewMode(false);
  };

  const loadForEdit = (entry: LearningJournalEntry) => {
    setEditingId(entry.id);
    setEntryDate(entry.entry_date);
    setSubjectId(entry.subject_id ? String(entry.subject_id) : '');
    setTopicsCovered(entry.topics_covered);
    setKeyLearnings(entry.key_learnings);
    setAchievements(entry.achievements);
    setChallengesFaced(entry.challenges_faced);
    setTomorrowsPriorities(entry.tomorrows_priorities);
    setPreviewMode(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        entry_date: entryDate,
        subject_id: subjectId ? Number(subjectId) : null,
        topics_covered: topicsCovered,
        key_learnings: keyLearnings,
        achievements,
        challenges_faced: challengesFaced,
        tomorrows_priorities: tomorrowsPriorities,
      };
      if (editingId) {
        await api.updateJournal(editingId, payload);
        onNotify('Learning journal entry updated.', 'success');
      } else {
        await api.createJournal(payload);
        onNotify('Learning journal entry saved.', 'success');
      }
      resetEditor();
      loadEntries();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save journal entry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteJournal(deleteTarget.id);
      if (editingId === deleteTarget.id) resetEditor();
      setDeleteTarget(null);
      onNotify('Journal entry deleted.', 'info');
      loadEntries();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete entry.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Structured 5-Section Markdown Editor */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? `Editing Journal Entry #${editingId}` : 'New Learning Journal Entry'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Supports Markdown formatting (**bold**, `provisions/sections`, and bullet lists with -)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewMode((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <Eye className="h-3.5 w-3.5" />
              {previewMode ? 'Back to Edit' : 'Markdown Preview'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetEditor}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0"
              >
                New Entry
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Study Date</label>
              <input
                type="date"
                required
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Associated Subject (Optional)
              </label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="">General / Multi-Subject Day</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {previewMode ? (
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-5 md:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">A. Topics Covered</h3>
                <div className="mt-1.5">
                  <SafeMarkdown text={topicsCovered} />
                </div>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">B. Key Learnings</h3>
                <div className="mt-1.5">
                  <SafeMarkdown text={keyLearnings} />
                </div>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">C. Achievements</h3>
                <div className="mt-1.5">
                  <SafeMarkdown text={achievements} />
                </div>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">D. Challenges Faced</h3>
                <div className="mt-1.5">
                  <SafeMarkdown text={challengesFaced} />
                </div>
              </div>
              <div className="md:col-span-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">E. Tomorrow&apos;s Priorities</h3>
                <div className="mt-1.5">
                  <SafeMarkdown text={tomorrowsPriorities} />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  A. Topics Covered
                </label>
                <textarea
                  rows={3}
                  value={topicsCovered}
                  onChange={(e) => setTopicsCovered(e.target.value)}
                  placeholder="- Ind AS 103 Business Combinations&#10;- Sec 45(4) & 9B Capital Gains"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  B. Key Learnings (Concepts, Formulas, Provisions)
                </label>
                <textarea
                  rows={3}
                  value={keyLearnings}
                  onChange={(e) => setKeyLearnings(e.target.value)}
                  placeholder="- Key accounting treatment, tax sections, formulas, takeaways..."
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  C. Achievements &amp; Milestones
                </label>
                <textarea
                  rows={3}
                  value={achievements}
                  onChange={(e) => setAchievements(e.target.value)}
                  placeholder="- Completed 4 lectures, mastered Forex hedging, scored 68% in mock..."
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  D. Challenges Faced &amp; Unresolved Doubts
                </label>
                <textarea
                  rows={3}
                  value={challengesFaced}
                  onChange={(e) => setChallengesFaced(e.target.value)}
                  placeholder="- Difficult adjustments needing extra practice or teacher clarification..."
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  E. Tomorrow&apos;s Priorities
                </label>
                <textarea
                  rows={2}
                  value={tomorrowsPriorities}
                  onChange={(e) => setTomorrowsPriorities(e.target.value)}
                  placeholder="- Top 3 non-negotiable academic priorities for tomorrow..."
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            {editingId && (
              <button
                type="button"
                onClick={resetEditor}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Cancel Edit
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              {saving ? 'Saving...' : editingId ? 'Update Entry' : 'Save Journal Entry'}
            </button>
          </div>
        </form>
      </section>

      {/* Chronological Learning History */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Chronological Learning History ({entries.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Search across all recorded topics, key provisions, achievements, and doubts
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search keyword, chapter, provision..."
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
        </div>

        {loading ? (
          <div className="mt-5 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="py-12 text-center">
            <BookOpen className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-700" />
            <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
              No learning journal entries yet.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Document your daily topics, key concepts, achievements, and tomorrow&apos;s plan using the editor above.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {entries.map((entry) => (
              <article
                key={entry.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-5 dark:border-slate-800 dark:bg-slate-950/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                      {formatDateDisplay(entry.entry_date, settings.date_format)}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-medium text-blue-700 dark:text-blue-400">
                      {entry.subject_code ? `${entry.subject_code} — ${entry.subject_name}` : 'General Study'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => loadForEdit(entry)}
                      className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(entry)}
                      className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {entry.topics_covered && (
                    <div>
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Topics Covered</div>
                      <div className="mt-1">
                        <SafeMarkdown text={entry.topics_covered} />
                      </div>
                    </div>
                  )}
                  {entry.key_learnings && (
                    <div>
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Key Learnings</div>
                      <div className="mt-1">
                        <SafeMarkdown text={entry.key_learnings} />
                      </div>
                    </div>
                  )}
                  {entry.achievements && (
                    <div>
                      <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Achievements</div>
                      <div className="mt-1">
                        <SafeMarkdown text={entry.achievements} />
                      </div>
                    </div>
                  )}
                  {entry.challenges_faced && (
                    <div>
                      <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">Challenges Faced</div>
                      <div className="mt-1">
                        <SafeMarkdown text={entry.challenges_faced} />
                      </div>
                    </div>
                  )}
                  {entry.tomorrows_priorities && (
                    <div className="md:col-span-2">
                      <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                        Tomorrow&apos;s Priorities
                      </div>
                      <div className="mt-1">
                        <SafeMarkdown text={entry.tomorrows_priorities} />
                      </div>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Learning Journal Entry?"
        message="This permanently removes this journal entry from your local database."
        confirmLabel="Delete Entry"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
