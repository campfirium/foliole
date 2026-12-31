import type { EpubSplitDepth, EpubSplitOutline } from '../../../../lib/core/import/epub/epubSplitDepth';
import type { Translate } from '../../../shared/localization/LocalizationProvider';

const LEVEL_KEYS = [
  'desktop.epubImport.split.whole',
  'desktop.epubImport.split.levelOne',
  'desktop.epubImport.split.levelTwo',
  'desktop.epubImport.split.levelThree'
] as const;

export function epubSplitLevelLabel(t: Translate, depth: EpubSplitDepth | null) {
  return t(depth === null ? 'desktop.epubImport.split.default' : LEVEL_KEYS[depth]);
}

/** Null unless something stays split further than the chosen level. */
export function epubSplitTooLongTitle(t: Translate, outline: EpubSplitOutline | undefined, depth: EpubSplitDepth | null) {
  if (!outline?.rows.some((row) => row.autoSplit)) return null;
  return t(depth === 0 ? 'desktop.epubImport.split.tooLongWhole' : 'desktop.epubImport.split.tooLong', {
    level: epubSplitLevelLabel(t, depth)
  });
}

export function EpubOutlineList(props: {
  autoLabel: string;
  /** Taller rows with larger text for touch screens. */
  comfortable?: boolean;
  label: string;
  locale: string;
  outline: EpubSplitOutline;
}) {
  const numbers = new Intl.NumberFormat(props.locale);
  const rowClassName = props.comfortable ? 'min-h-9 items-center text-sm' : 'items-baseline text-[13px]';
  const tagClassName = props.comfortable ? 'border-companion-divider' : 'border-border';
  const { rows } = props.outline;
  const holdsRows = (index: number) => (rows[index + 1]?.level ?? 0) > rows[index]!.level;
  const grouped = rows.some((_, index) => holdsRows(index));
  const startsGroup = (index: number) => index > 0 && rows[index]!.level === 1
    && (holdsRows(index) || rows[index - 1]!.level > 1);
  const titleClassName = (index: number) => {
    if (holdsRows(index)) return 'font-medium text-foreground';
    return grouped ? 'text-foreground/65' : 'text-foreground/80';
  };
  return (
    <ul aria-label={props.label} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      {rows.map((row, index) => (
        <li aria-level={row.level} className={`flex leading-5 ${rowClassName} ${startsGroup(index) ? 'mt-2.5' : ''}`}
          key={index} style={{ paddingLeft: (row.level - 1) * 20 }}>
          <span className={`min-w-0 flex-1 px-1.5 py-1 ${titleClassName(index)}`}>
            {row.title}
            {row.autoSplit ? (
              <span className={`ml-2 inline-block rounded border px-1 text-[11px] font-normal text-foreground/65 ${tagClassName}`}>
                {props.autoLabel}
              </span>
            ) : null}
          </span>
          {row.characters ? (
            <span className="shrink-0 pr-2 text-[12px] tabular-nums text-foreground/55">{numbers.format(row.characters)}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
