import { forwardRef, type ReactNode } from 'react';

/** One choice of a list of which only one can be picked. */
export const HighlightChoiceRow = forwardRef<HTMLLabelElement, {
  checked: boolean; children: ReactNode; group: string; onSelect: () => void;
}>(({ checked, children, group, onSelect }, ref) => (
  <label className="relative flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-[var(--app-control-bg-hover-color)] has-[:checked]:bg-foreground/[0.06] has-[:focus-visible]:bg-[var(--app-control-bg-hover-color)]"
    ref={ref}>
    <input checked={checked} className="sr-only" name={group} onChange={onSelect} type="radio" />
    {children}
  </label>
));
HighlightChoiceRow.displayName = 'HighlightChoiceRow';
