import { Rows3 } from 'lucide-react';

import { useTranslation, type Translate } from '../../../shared/localization/LocalizationProvider';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuTrigger, AppIconButton } from '../../../shared/ui';

import { STRUCTURE_LINES_ALL } from './structureViewLayout';
import { setStructureLines, useStructureViewStore } from './structureViewStore';

function describeLines(lines: number, t: Translate) {
  if (!lines) return t('desktop.structureView.lines.titles');
  return lines === STRUCTURE_LINES_ALL ? t('desktop.structureView.lines.all') : t('desktop.structureView.lines.count', { count: lines + 1 });
}

export function StructureLinesMenu() {
  const t = useTranslation();
  const lines = useStructureViewStore(state => state.lines);
  const label = t('desktop.structureView.lines');
  const value = describeLines(lines, t);
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <AppIconButton className="size-[30px]" icon={<Rows3 className="size-4" />} label={label} title={label} />
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="start">
        <label className="structure-lines">
          <input
            aria-label={label}
            aria-valuetext={value}
            max={STRUCTURE_LINES_ALL}
            min={0}
            onChange={event => setStructureLines(Number(event.currentTarget.value))}
            type="range"
            value={lines}
          />
          <span>{value}</span>
        </label>
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
