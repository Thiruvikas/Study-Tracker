import React, { useEffect, useState } from 'react';
import type { AppSettings, DailyRemarksRecord } from '../shared/types';
import { api } from '../lib/api';
import { formatDateDisplay } from '../lib/format';
import { Modal } from './ui/Modal';

interface DailyRemarksModalProps {
  open: boolean;
  date: string;
  initialRemarks: DailyRemarksRecord | null;
  settings: AppSettings;
  onClose: () => void;
  onSaved: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function DailyRemarksModal({
  open,
  date,
  initialRemarks,
  settings,
  onClose,
  onSaved,
  onNotify,
}: DailyRemarksModalProps) {
  const [general, setGeneral] = useState('');
  const [reduced, setReduced] = useState('');
  const [distractions, setDistractions] = useState('');
  const [reflections, setReflections] = useState('');
  const [improvements, setImprovements] = useState('');
  const [events, setEvents] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setGeneral(initialRemarks?.general_observations || '');
    setReduced(initialRemarks?.reduced_productivity_reasons || '');
    setDistractions(initialRemarks?.distractions || '');
    setReflections(initialRemarks?.personal_reflections || '');
    setImprovements(initialRemarks?.areas_for_improvement || '');
    setEvents(initialRemarks?.important_events || '');
  }, [open, date, initialRemarks]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.saveRemarks(date, {
        general_observations: general,
        reduced_productivity_reasons: reduced,
        distractions,
        personal_reflections: reflections,
        areas_for_improvement: improvements,
        important_events: events,
      });
      onNotify(`Daily remarks saved for ${formatDateDisplay(date, settings.date_format)}.`, 'success');
      onSaved();
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save remarks.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Daily Remarks — ${formatDateDisplay(date, settings.date_format)}`}
      subtitle="Permanently linked to this calendar date and included in Excel exports."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              General Observations
            </label>
            <textarea
              rows={3}
              value={general}
              onChange={(e) => setGeneral(e.target.value)}
              placeholder="Energy levels, pace, concentration quality..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Reasons for Reduced Productivity
            </label>
            <textarea
              rows={3}
              value={reduced}
              onChange={(e) => setReduced(e.target.value)}
              placeholder="Fatigue, difficult topic bottlenecks, late start..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Distractions &amp; Interruptions
            </label>
            <textarea
              rows={3}
              value={distractions}
              onChange={(e) => setDistractions(e.target.value)}
              placeholder="Phone usage, unexpected errands, visitors..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Personal Reflections
            </label>
            <textarea
              rows={3}
              value={reflections}
              onChange={(e) => setReflections(e.target.value)}
              placeholder="What worked well today? Confidence check..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Areas Requiring Improvement
            </label>
            <textarea
              rows={3}
              value={improvements}
              onChange={(e) => setImprovements(e.target.value)}
              placeholder="Adjustments for tomorrow's routine or revision method..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Important Events Affecting Schedule
            </label>
            <textarea
              rows={3}
              value={events}
              onChange={(e) => setEvents(e.target.value)}
              placeholder="Health, family events, ICAI notifications, mock exam day..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            {saving ? 'Saving...' : 'Save Daily Remarks'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
