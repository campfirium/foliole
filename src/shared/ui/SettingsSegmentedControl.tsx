import type { ReactNode } from 'react';

import {
  SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME,
  SettingsControlSlot,
  SettingsRow
} from './SettingsLayout';
import { settingsTouchChoiceButtonClassName, settingsTouchChoiceGroupClassName } from './settingsTouchChoiceStyles';

import { cn } from '@/shared/lib/utils';

interface SettingsSegmentedOption {
  ariaLabel?: string;
  disabled?: boolean;
  label: ReactNode;
  value: string;
}

interface SettingsSegmentedControlProps {
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  options: SettingsSegmentedOption[];
  value: string;
  variant?: 'default' | 'touch';
}

interface SettingsSegmentedRowProps extends Omit<SettingsSegmentedControlProps, 'ariaLabel'> {
  ariaLabel?: string;
  controlAlignment?: 'center' | 'description';
  controlFooter?: ReactNode;
  description?: ReactNode;
  label: string;
}

export function SettingsSegmentedControl({
  ariaLabel,
  className,
  disabled = false,
  onChange,
  options,
  value,
  variant = 'default'
}: SettingsSegmentedControlProps) {
  return (
    <div
      aria-label={ariaLabel}
      className={cn(
        variant === 'touch' ? settingsTouchChoiceGroupClassName :
          'inline-flex h-9 max-w-full items-stretch overflow-hidden rounded-md border border-settings-control-border bg-settings-control text-ui-md transition-colors hover:border-settings-control-border-hover',
        disabled && 'pointer-events-none opacity-50',
        className
      )}
      role="radiogroup"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            aria-checked={active}
            aria-label={option.ariaLabel}
            className={variant === 'touch' ? settingsTouchChoiceButtonClassName(active) : cn(
              'min-w-0 max-w-[12rem] shrink-0 border-l border-settings-control-border/35 px-3 text-foreground/68 transition-colors first:border-l-0',
              'flex h-full items-center justify-center whitespace-nowrap',
              'hover:bg-settings-control-hover hover:text-foreground',
              'focus-visible:relative focus-visible:z-surface focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring',
              active && 'bg-settings-segmented-active font-medium text-settings-segmented-active-foreground'
            )}
            disabled={disabled || option.disabled}
            key={option.value}
            onClick={() => onChange(option.value)}
            role="radio"
            type="button"
          >
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SettingsSegmentedRow(props: SettingsSegmentedRowProps) {
  return (
    <SettingsRow description={props.description} title={props.label}>
      <SettingsControlSlot className={cn(
        SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME,
        props.controlAlignment === 'description' && 'mt-5 self-start max-[1080px]:mt-0'
      )}>
        <div className="flex max-w-full flex-col items-start gap-3">
          <SettingsSegmentedControl
            ariaLabel={props.ariaLabel ?? props.label}
            {...(props.variant ? { variant: props.variant } : {})}
            {...(props.className !== undefined ? { className: props.className } : {})}
            {...(props.disabled !== undefined ? { disabled: props.disabled } : {})}
            onChange={props.onChange}
            options={props.options}
            value={props.value}
          />
          {props.controlFooter}
        </div>
      </SettingsControlSlot>
    </SettingsRow>
  );
}
