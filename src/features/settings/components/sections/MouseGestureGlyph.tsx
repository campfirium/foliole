import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus } from 'lucide-react';

import type { EditorMouseGestureDirection } from '../../../editor/model/editorMouseGestures';

import { cn } from '@/shared/lib/utils';

const ICONS = { down: ArrowDown, left: ArrowLeft, right: ArrowRight, up: ArrowUp };

export function MouseGestureGlyph(props: {
  add?: boolean;
  className?: string;
  directions?: EditorMouseGestureDirection[];
  label: string;
}) {
  // Long gestures fold into rows of four, so every glyph keeps the same size.
  const folded = (props.directions?.length ?? 0) > 3;
  return (
    <span
      aria-label={props.label}
      className={cn(
        'h-9 w-20 rounded-md border bg-settings-control px-2 text-foreground',
        folded ? 'inline-grid grid-cols-4 place-content-center justify-items-center gap-y-0.5' : 'inline-flex items-center justify-center gap-1',
        props.add ? 'border-dashed border-settings-control-border-hover' : 'border-transparent',
        props.className
      )}
      role="img"
    >
      {props.add ? (
        <Plus aria-hidden="true" size={17} />
      ) : (
        props.directions?.map((direction, index) => {
          const Icon = ICONS[direction];
          return <Icon aria-hidden="true" key={`${direction}-${index}`} size={folded ? 14 : 16} />;
        })
      )}
    </span>
  );
}
