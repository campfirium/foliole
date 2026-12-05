import { useEffect, useRef, useState, type FormEvent } from 'react';

import { DEFAULT_DIVE_LEAD_DAYS, diveTargetSchema, type DiveTarget } from '../../../../lib/core/nodes/diveTarget';

type Options = {
  diveId: string;
  load(diveId: string): Promise<DiveTarget | null>;
  save(diveId: string, target: DiveTarget | null): Promise<unknown>;
  onSaved(): void;
  onError(action: 'load' | 'save', error: unknown): void;
};

/** The Deep Dive fields shared by the desktop dialog and the phone sheet. Turning Deep Dive off saves no target. */
export function useDiveTargetForm(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [stored, setStored] = useState<DiveTarget | null | undefined>(undefined);
  const [enabled, setEnabled] = useState(false);
  const [targetDate, setTargetDate] = useState('');
  const [leadDays, setLeadDays] = useState(String(DEFAULT_DIVE_LEAD_DAYS));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    void latest.current.load(options.diveId).then(target => {
      if (!active) return;
      setStored(target);
      setEnabled(Boolean(target));
      setTargetDate(target?.targetDate ?? '');
      setLeadDays(String(target?.leadDays ?? DEFAULT_DIVE_LEAD_DAYS));
    }).catch((error: unknown) => { if (active) latest.current.onError('load', error); });
    return () => { active = false; };
  }, [options.diveId]);

  const parsed = enabled
    ? diveTargetSchema.safeParse({ targetDate, leadDays: leadDays.trim() ? Number(leadDays) : Number.NaN })
    : null;
  return {
    enabled, setEnabled, targetDate, setTargetDate, leadDays, setLeadDays,
    loaded: stored !== undefined,
    canSave: stored !== undefined && !saving && parsed?.success !== false,
    submit: (event: FormEvent) => {
      event.preventDefault();
      if (stored === undefined || saving || parsed?.success === false) return;
      setSaving(true);
      void latest.current.save(options.diveId, parsed?.data ?? null).then(() => latest.current.onSaved()).catch((error: unknown) => {
        latest.current.onError('save', error);
        setSaving(false);
      });
    }
  };
}

/** Opens the platform date picker; a click alone does not open it in desktop Chromium. */
export function showDiveTargetDatePicker(input: HTMLInputElement) {
  try { input.showPicker?.(); } catch { /* The picker needs a user gesture; the field still accepts typing. */ }
}

/** A stored calendar date shown in the interface language, read as a local day so no time zone moves it. */
export function formatDiveTargetDate(value: string, locale: string) {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(year, month - 1, day));
}
