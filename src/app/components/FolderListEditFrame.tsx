import { useLayoutEffect, useState, type RefObject } from 'react';

const OUTSET = 19;
const CORNER = 10;
const MIN_STEP = 30;

/** The outline joins the settings bar with the part being edited, so it bends when that part is one card wide. */
export function folderListFramePath(box: { barBottom: number; bottom: number; right: number; targetRight: number; top: number }) {
  const { barBottom, bottom, right, targetRight, top } = box;
  const left = -OUTSET;
  const q = CORNER;
  const start = `M${left + q} ${top}H${right - q}q${q} 0 ${q} ${q}`;
  const end = `H${left + q}q${-q} 0 ${-q} ${-q}V${top + q}q0 ${-q} ${q} ${-q}z`;
  if (targetRight >= right - MIN_STEP) return `${start}V${bottom - q}q0 ${q} ${-q} ${q}${end}`;
  return `${start}V${barBottom - q}q0 ${q} ${-q} ${q}H${targetRight + q}q${-q} 0 ${-q} ${q}V${bottom - q}q0 ${q} ${-q} ${q}${end}`;
}

export function FolderListEditFrame({ bends, containerRef }: { bends: boolean; containerRef: RefObject<HTMLElement | null> }) {
  const [path, setPath] = useState('');
  useLayoutEffect(() => {
    const container = containerRef.current;
    const find = (part: string) => container?.querySelector<HTMLElement>(`[data-view-edit="${part}"]`);
    const bar = find('bar');
    if (!container || !bar) return;
    const measure = () => {
      const origin = container.getBoundingClientRect();
      const barBox = bar.getBoundingClientRect();
      const target = find('target')?.getBoundingClientRect() ?? barBox;
      const right = origin.width + OUTSET;
      setPath(folderListFramePath({
        barBottom: barBox.bottom - origin.top, bottom: target.bottom - origin.top + 8, right,
        targetRight: bends ? target.right - origin.left + 12 : right, top: barBox.top - origin.top
      }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    for (const element of [container, bar, find('target')]) if (element) observer.observe(element);
    return () => observer.disconnect();
  });
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-px w-px overflow-visible" data-testid="folder-list-edit-frame">
      <path
        d={path} fill="rgb(var(--role-accent-rgb) / 0.05)" stroke="rgb(var(--role-accent-rgb))"
        strokeDasharray="4 3" strokeWidth="1.5"
      />
    </svg>
  );
}
