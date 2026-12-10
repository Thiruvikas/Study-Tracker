import React, { useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import type { AppSettings, SubjectWithProgress } from '../shared/types';
import { api } from '../lib/api';

interface SettingsViewProps {
  settings: AppSettings;
  subjects: SubjectWithProgress[];
  onSettingsUpdated: (next: AppSettings) => void;
  onSubjectsUpdated: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SettingsView({
  settings,
  subjects,
  onSettingsUpdated,
  onSubjectsUpdated,
  onNotify,
}: SettingsViewProps) {
  const [form, setForm] = useState<AppSettings>(settings);
  const [newCategory, setNewCategory] = useState('');
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Subject customization drafts
  const [subjectDrafts, setSubjectDrafts] = useState<
    Record<number, { code: string; name: string; color: string; chaptersText: string }>
  >({});
  const [savingSubId, setSavingSubId] = useState<number | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    const map: Record<number, { code: string; name: string; color: string; chaptersText: string }> = {};
    for (const s of subjects) {
      map[s.id] = {
        code: s.code,
        name: s.name,
        color: s.color,
        chaptersText: (s.chapters || []).join(', '),
      };
    }
    setSubjectDrafts(map);
  }, [subjects]);

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    const th = form.heatmap_thresholds;
    if (!(th.low_max < th.moderate_max && th.moderate_max < th.high_max && th.high_max < th.very_high_max)) {
      onNotify('Heatmap thresholds must increase strictly from Light to Very High.', 'error');
      return;
    }
    setSavingGeneral(true);
    try {
      const res = await api.updateSettings(form);
      onSettingsUpdated(res.settings);
      onNotify('Settings saved and daily summaries recalculated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleAddCategory = () => {
    const trimmed = newCategory.trim();
    if (!trimmed) return;
    if (form.activity_categories.includes(trimmed)) {
      onNotify('That activity category already exists.', 'info');
      return;
    }
    setForm((prev) => ({
      ...prev,
      activity_categories: [...prev.activity_categories, trimmed],
    }));
    setNewCategory('');
  };

  const handleRemoveCategory = (cat: string) => {
    if (form.activity_categories.length <= 1) {
      onNotify('At least one activity category is required.', 'error');
      return;
    }
    setForm((prev) => ({
      ...prev,
      activity_categories: prev.activity_categories.filter((c) => c !== cat),
    }));
  };

  const handleSaveSubject = async (id: number) => {
    const draft = subjectDrafts[id];
    if (!draft) return;
    setSavingSubId(id);
    try {
      const chapters = draft.chaptersText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      await api.updateSubject(id, {
        code: draft.code,
        name: draft.name,
        color: draft.color,
        chapters,
      });
      onNotify(`Saved ${draft.code} name and chapters.`, 'success');
      onSubjectsUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update subject.', 'error');
    } finally {
      setSavingSubId(null);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveGeneral} className="space-y-6">
        {/* Targets & Thresholds */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Study Targets &amp; Heatmap Intensity Thresholds
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Changes immediately update daily target percentages, productive-day streaks, and calendar heatmap colors
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Daily Study Target (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={24}
                step={0.5}
                value={form.daily_target_hours}
                onChange={(e) => setForm({ ...form, daily_target_hours: Number(e.target.value) })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Weekly Study Target (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                step={1}
                value={form.weekly_target_hours}
                onChange={(e) => setForm({ ...form, weekly_target_hours: Number(e.target.value) })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Minimum Productive-Day Hours (For Streaks)
              </label>
              <input
                type="number"
                min={0.5}
                max={24}
                step={0.5}
                value={form.min_productive_hours}
                onChange={(e) => setForm({ ...form, min_productive_hours: Number(e.target.value) })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Calendar Heatmap Hour Tiers
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400">Light Max (&lt; hrs)</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  step={0.5}
                  value={form.heatmap_thresholds.low_max}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      heatmap_thresholds: { ...form.heatmap_thresholds, low_max: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400">Moderate Max (hrs)</label>
                <input
                  type="number"
                  min={2}
                  max={21}
                  step={0.5}
                  value={form.heatmap_thresholds.moderate_max}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      heatmap_thresholds: { ...form.heatmap_thresholds, moderate_max: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400">High Max (hrs)</label>
                <input
                  type="number"
                  min={3}
                  max={22}
                  step={0.5}
                  value={form.heatmap_thresholds.high_max}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      heatmap_thresholds: { ...form.heatmap_thresholds, high_max: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400">Target Exceeded (≥ hrs)</label>
                <input
                  type="number"
                  min={4}
                  max={24}
                  step={0.5}
                  value={form.heatmap_thresholds.very_high_max}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      heatmap_thresholds: { ...form.heatmap_thresholds, very_high_max: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Display, Formatting & Timer Preferences */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Appearance, Regional Formatting &amp; Timer Notifications
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Theme</label>
              <select
                value={form.theme}
                onChange={(e) => setForm({ ...form, theme: e.target.value as 'light' | 'dark' })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Date Format</label>
              <select
                value={form.date_format}
                onChange={(e) =>
                  setForm({ ...form, date_format: e.target.value as AppSettings['date_format'] })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="DD MMM YYYY">DD MMM YYYY (09 Dec 2026)</option>
                <option value="DD-MM-YYYY">DD-MM-YYYY (09-12-2026)</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-09)</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY (12/09/2026)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Time Format</label>
              <select
                value={form.time_format}
                onChange={(e) => setForm({ ...form, time_format: e.target.value as '12h' | '24h' })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="12h">12-hour (AM / PM)</option>
                <option value="24h">24-hour (Military)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Weekly Starting Day
              </label>
              <select
                value={form.week_start_day}
                onChange={(e) =>
                  setForm({ ...form, week_start_day: e.target.value as 'Monday' | 'Sunday' })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="Monday">Monday</option>
                <option value="Sunday">Sunday</option>
              </select>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-6 border-t border-slate-100 pt-4 text-sm dark:border-slate-800">
            <label className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.timer_sound_enabled}
                onChange={(e) => setForm({ ...form, timer_sound_enabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              Enable subtle offline audio chime on timer start &amp; stop
            </label>
            <label className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.timer_hourly_reminder}
                onChange={(e) => setForm({ ...form, timer_hourly_reminder: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              Hourly study milestone chime while timer is running
            </label>
          </div>
        </section>

        {/* Activity Categories */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Study Activity Categories
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Customise the activity types selectable in the Digital Study Timer and Excel filters
            </p>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {form.activity_categories.map((cat) => (
              <div
                key={cat}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <span>{cat}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveCategory(cat)}
                  aria-label={`Remove ${cat}`}
                  className="text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="mt-3 flex max-w-md gap-2">
            <input
              type="text"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="Add custom activity category..."
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={handleAddCategory}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingGeneral}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            <Save className="h-4 w-4" />
            {savingGeneral ? 'Saving Settings...' : 'Save Application Settings'}
          </button>
        </div>
      </form>

      {/* CA Final Subject Names & Chapter Lists */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            CA Final Subject Names &amp; Chapter Lists
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Rename subjects or add comma-separated chapter names to enable instant autocomplete in the Digital Study Timer
          </p>
        </div>

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
          {subjects.map((sub) => {
            const draft = subjectDrafts[sub.id];
            if (!draft) return null;
            return (
              <div key={sub.id} className="grid grid-cols-1 gap-3 py-4 lg:grid-cols-12 lg:items-end">
                <div className="lg:col-span-2">
                  <label className="block text-xs text-slate-500 dark:text-slate-400">Code</label>
                  <input
                    type="text"
                    value={draft.code}
                    onChange={(e) =>
                      setSubjectDrafts({ ...subjectDrafts, [sub.id]: { ...draft, code: e.target.value } })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="lg:col-span-4">
                  <label className="block text-xs text-slate-500 dark:text-slate-400">Subject Full Name</label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) =>
                      setSubjectDrafts({ ...subjectDrafts, [sub.id]: { ...draft, name: e.target.value } })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="lg:col-span-4">
                  <label className="block text-xs text-slate-500 dark:text-slate-400">
                    Chapters (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={draft.chaptersText}
                    onChange={(e) =>
                      setSubjectDrafts({ ...subjectDrafts, [sub.id]: { ...draft, chaptersText: e.target.value } })
                    }
                    placeholder="e.g. Ind AS 115, Ind AS 116, Consolidation"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="flex items-center gap-2 lg:col-span-2">
                  <input
                    type="color"
                    value={draft.color}
                    aria-label={`${draft.code} color`}
                    onChange={(e) =>
                      setSubjectDrafts({ ...subjectDrafts, [sub.id]: { ...draft, color: e.target.value } })
                    }
                    className="h-9 w-10 cursor-pointer rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveSubject(sub.id)}
                    disabled={savingSubId === sub.id}
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap"
                  >
                    {savingSubId === sub.id ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
