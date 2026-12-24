import { NodeTreeRowIcon } from '../features/nodes/components/NodeTreeRowIcon';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { CompanionMaterialCount } from '../shared/platform/companion/browse/companionDirectoryCounts';

export function hasMaterialCounts(counts: CompanionMaterialCount | undefined): counts is CompanionMaterialCount {
  return Boolean(counts && (counts.excerpts > 0 || counts.items > 0));
}

/** Excerpt and Item totals, marked with the same icons as the Outline. A zero is left out. */
export function CompanionMaterialCounts(props: { counts: CompanionMaterialCount; id?: string }) {
  const t = useTranslation();
  const { excerpts, items } = props.counts;
  return <span className="companion-material-counts" id={props.id}>
    {excerpts > 0 && <MaterialCount count={excerpts} kind="reading"
      label={t(excerpts === 1 ? 'desktop.folderList.count.excerpt' : 'desktop.folderList.count.excerpts', { count: excerpts })} />}
    {excerpts > 0 && items > 0 && ' '}
    {items > 0 && <MaterialCount count={items} kind="review"
      label={t(items === 1 ? 'desktop.folderList.count.item' : 'desktop.folderList.count.items', { count: items })} />}
  </span>;
}

function MaterialCount(props: { count: number; kind: 'reading' | 'review'; label: string }) {
  return <span className="inline-flex items-center">
    <span aria-hidden="true" className="inline-flex items-center">
      <NodeTreeRowIcon baseOnly kind={props.kind} state="pending" />
      {/* The number, not the icon, sets the baseline shared with the text beside it. */}
      <span className="self-baseline">{props.count}</span>
    </span>
    <span className="sr-only">{props.label}</span>
  </span>;
}
