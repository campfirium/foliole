import { useEffect, useRef, useState, type FormEvent } from 'react';

import { DEFAULT_DIVE_LEAD_DAYS, diveTargetSchema, type DiveTarget } from '../../../../lib/core/nodes/diveTarget';

type Options = {
  diveId: string;
  load(diveId: string): Promise<DiveTarget | null>;
  save(diveId: string, target: DiveTarget | null): Promise<unknown>;
  onSaved(): void;
  onError(action: 'load' | 'save', error: unknown): void;
};

/** The Dive settings fields shared by the desktop dialog and the phone sheet. */
export function useDiveTargetForm(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [stored, setStored] = useState<DiveTarget | null | undefined>(undefined);
  const [targetDate, setTargetDate] = useState('');
  const [leadDays, setLeadDays] = useState(String(DEFAULT_DIVE_LEAD_DAYS));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    void latest.current.load(options.diveId).then(target => {
      if (!active) return;
      setStored(target);
      setTargetDate(target?.targetDate ?? '');
      setLeadDays(String(target?.leadDays ?? DEFAULT_DIVE_LEAD_DAYS));
    }).catch((error: unknown) => { if (active) latest.current.onError('load', error); });
    return () => { active = false; };
  }, [options.diveId]);

  const parsed = targetDate
    ? diveTargetSchema.safeParse({ targetDate, leadDays: leadDays.trim() ? Number(leadDays) : Number.NaN })
    : null;
  const save = (target: DiveTarget | null) => {
    if (saving) return;
    setSaving(true);
    void latest.current.save(options.diveId, target).then(() => latest.current.onSaved()).catch((error: unknown) => {
      latest.current.onError('save', error);
      setSaving(false);
    });
  };
  return {
    targetDate, setTargetDate, leadDays, setLeadDays,
    canSave: stored !== undefined && !saving && parsed?.success !== false,
    canClear: Boolean(stored) && !saving,
    submit: (event: FormEvent) => {
      event.preventDefault();
      if (stored === undefined || parsed?.success === false) return;
      save(parsed?.data ?? null);
    },
    clear: () => save(null)
  };
}

const DAYS_SLOT = '\u0000';

/** Splits the "{days} days before" sentence around the place of its input. */
export function splitDiveLeadDaysLabel(format: (days: string) => string) {
  const [before, after] = format(DAYS_SLOT).split(DAYS_SLOT);
  return { before, after };
}
