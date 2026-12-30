import { SlidersHorizontal } from 'lucide-react';

import { useTranslation, type Translate } from '../../../shared/localization/LocalizationProvider';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuTrigger, AppIconButton } from '../../../shared/ui';

import { fitStructureColumns, readMaxStructureColumns } from './structureCardColumns';
import { STRUCTURE_FONT_SIZE, STRUCTURE_LINES_ALL } from './structureViewLayout';
import { setStructureColumns, setStructureFontSize, setStructureLines, useStructureViewStore } from './structureViewStore';

function describeLines(lines: number, t: Translate) {
  if (!lines) return t('desktop.structureView.lines.titles');
  return lines === STRUCTURE_LINES_ALL ? t('desktop.structureView.lines.all') : t('desktop.structureView.lines.count', { count: lines + 1 });
}

function CardSlider(props: { label: string; max: number; min: number; onChange: (value: number) => void; text: string; value: number }) {
  return (
    <label className="structure-slider">
      <input
        aria-label={props.label}
        aria-valuetext={props.text}
        disabled={props.min === props.max}
        max={props.max}
        min={props.min}
        onChange={event => props.onChange(Number(event.currentTarget.value))}
        type="range"
        value={props.value}
      />
      <span>{props.text}</span>
    </label>
  );
}

export function StructureCardsMenu() {
  const t = useTranslation();
  const lines = useStructureViewStore(state => state.lines);
  const fontSize = useStructureViewStore(state => state.fontSize);
  const boardWidth = useStructureViewStore(state => state.boardWidth);
  const cardWidth = useStructureViewStore(state => state.cardWidth);
  const columns = fitStructureColumns(boardWidth, cardWidth);
  const label = t('desktop.structureView.size');
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <AppIconButton className="size-[30px]" icon={<SlidersHorizontal className="size-4" />} label={label} title={label} />
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="start">
        <CardSlider
          label={t('desktop.structureView.columns')}
          max={readMaxStructureColumns(boardWidth)}
          min={1}
          onChange={setStructureColumns}
          text={columns === 1 ? t('desktop.structureView.columns.one') : t('desktop.structureView.columns.count', { count: columns })}
          value={columns}
        />
        <CardSlider
          label={t('desktop.structureView.lines')}
          max={STRUCTURE_LINES_ALL}
          min={0}
          onChange={setStructureLines}
          text={describeLines(lines, t)}
          value={lines}
        />
        <CardSlider
          label={t('desktop.structureView.fontSize')}
          max={STRUCTURE_FONT_SIZE.max}
          min={STRUCTURE_FONT_SIZE.min}
          onChange={setStructureFontSize}
          text={`${fontSize} px`}
          value={fontSize}
        />
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
