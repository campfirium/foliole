import { Check, Minus } from 'lucide-react';

/**
 * Minimalist rounded checkbox used across the Feed management table in place of the browser's default square.
 * Checked stays light (a tick on a faint tint) so a fully selected list does not read as a column of dark blocks.
 */
export function FeedCheckbox({ ariaLabel, checked, className = '', dataFeedSelect, dataTestId, disabled, indeterminate = false, onChange }: {
  ariaLabel: string;
  checked: boolean;
  className?: string;
  dataFeedSelect?: string;
  dataTestId?: string;
  disabled?: boolean;
  indeterminate?: boolean;
  onChange: () => void;
}) {
  const filled = checked || indeterminate;
  return (
    <label className={`relative flex size-6 cursor-pointer items-center justify-center ${disabled ? 'pointer-events-none opacity-35' : ''} ${className}`}>
      <input
        aria-label={ariaLabel}
        checked={checked}
        className="peer sr-only"
        data-feed-select={dataFeedSelect}
        data-testid={dataTestId}
        disabled={disabled}
        onChange={onChange}
        ref={(element) => { if (element) element.indeterminate = indeterminate; }}
        type="checkbox"
      />
      <span
        aria-hidden="true"
        className={`flex size-[15px] items-center justify-center rounded-[4.5px] border-[1.5px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-foreground/30 ${
          filled
            ? 'border-foreground/30 bg-foreground/[0.05] text-foreground/70'
            : 'border-foreground/25 bg-transparent hover:border-foreground/50'
        }`}
      >
        {checked ? <Check size={10} strokeWidth={2.8} /> : indeterminate ? <Minus size={10} strokeWidth={2.8} /> : null}
      </span>
    </label>
  );
}
