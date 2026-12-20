import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

import { AppSpinner } from './EmptyState';

import { cn } from '@/shared/lib/utils';

export { SettingsSection } from './SettingsSection';

export { SettingsRow } from './SettingsRow';

export const SETTINGS_ACTION_BUTTON_WIDTH_CLASS_NAME = 'min-w-36';
export const SETTINGS_INPUT_WIDTH_CLASS_NAME = 'flex-[0_0_160px] max-w-full';
export const SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME = 'flex-[0_0_auto] max-w-full';
export const SETTINGS_COMPOUND_CONTROL_WIDTH_CLASS_NAME = SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME;
export const SETTINGS_INPUT_VALUE_WIDTH_CLASS_NAME = 'w-20';
export const SETTINGS_RANGE_WIDTH_CLASS_NAME = 'w-36';
export const SETTINGS_VALUE_WIDTH_CLASS_NAME = 'min-w-10';
export const SETTINGS_PATH_FIELD_WIDTH_CLASS_NAME = SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME;
export const SETTINGS_PATH_BUTTON_WIDTH_CLASS_NAME = 'w-40 max-w-full';
export const SETTINGS_PATH_CONTROL_CLASS_NAME = 'flex max-w-full items-center justify-end gap-2 max-[1080px]:justify-start';
export const SETTINGS_PATH_RESET_BUTTON_CLASS_NAME = 'size-9 rounded-sm';
export const SETTINGS_SELECT_WIDTH_CLASS_NAME = 'w-auto max-w-[260px]';
export const SETTINGS_SURFACE_SIDEBAR_GRID_CLASS_NAME = 'xl:grid-cols-[minmax(0,1fr)_300px]';
const SETTINGS_HOTKEY_LIST_COLUMNS_CLASS_NAME = 'grid-cols-[minmax(0,1fr)_auto]';

export type SettingsHotkeyChipState = 'assigned' | 'empty' | 'recording';

export function settingsHotkeySearchPanelClassName(className?: string) {
  return cn('border-b border-settings-divider/55 px-5 py-4', className);
}

export function settingsHotkeySearchFieldClassName(className?: string) {
  return settingsFieldClassName(cn('h-9 w-full pl-9 pr-10', className));
}

export function settingsHotkeyChipClassName(state: SettingsHotkeyChipState, className?: string) {
  return cn(
    'group inline-flex h-7 max-w-[34ch] cursor-pointer items-center justify-center gap-1 rounded-sm border border-transparent bg-settings-control px-2.5 py-0 font-mono text-ui-md text-foreground transition-colors',
    state === 'recording' && 'bg-settings-control-active text-foreground ring-1 ring-ring',
    state === 'empty' && 'text-foreground/55',
    'hover:bg-settings-control-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
    className
  );
}

export function settingsHotkeyChipClearClassName(className?: string) {
  return cn(
    'inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-foreground/50 transition-colors',
    'hover:bg-settings-control-active hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
    className
  );
}

export function settingsHotkeyRowClassName(className?: string) {
  return cn('grid min-h-11 items-center gap-4 border-t border-settings-divider/55 px-5 py-1.5 first:border-t-0', SETTINGS_HOTKEY_LIST_COLUMNS_CLASS_NAME, className);
}

export function settingsFieldClassName(className?: string) {
  return cn(
    'app-focus-boundary h-9 w-full min-w-0 rounded-md border border-settings-control-border bg-settings-control px-3 text-ui-md text-foreground transition-colors',
    'hover:border-settings-control-border-hover hover:bg-settings-control-hover',
    'focus-visible:border-settings-control-border-hover [:root:not([data-desktop-focus])_&]:focus-visible:bg-settings-control-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
    'disabled:cursor-not-allowed disabled:opacity-45',
    className
  );
}

export function settingsCompactFieldClassName(className?: string) {
  return settingsFieldClassName(cn('h-8 rounded-sm px-2 text-center', className));
}

export function settingsButtonClassName(className?: string) {
  return cn(
    'inline-flex h-9 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-md border border-settings-control-border bg-settings-control px-3 text-ui-md text-foreground/88 transition-colors',
    'hover:border-settings-control-border-hover hover:bg-settings-control-hover hover:text-foreground',
    'active:bg-settings-control-active focus-visible:border-settings-control-border-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
    'disabled:pointer-events-none disabled:opacity-45',
    className
  );
}

export const SettingsButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; loadingLabel?: ReactNode }>(
  function SettingsButton({ children, className, disabled = false, loading = false, loadingLabel, type = 'button', ...rest }, ref) {
    return (
      <button
        aria-busy={loading || undefined}
        className={settingsButtonClassName(cn('gap-2', loading && 'disabled:opacity-100', className))}
        disabled={disabled || loading}
        ref={ref}
        type={type}
        {...rest}
      >
        {loading ? <AppSpinner className="pointer-events-none shrink-0" decorative size="sm" /> : null}
        <span className="inline-flex min-w-0 items-center justify-center gap-2">{loading ? loadingLabel ?? children : children}</span>
      </button>
    );
  }
);

export function settingsCompactButtonClassName(className?: string) {
  return settingsButtonClassName(cn('size-8 rounded-sm px-0', className));
}

export function settingsCompactUtilityIconButtonClassName(active = false, className?: string) {
  return settingsUtilityIconButtonClassName(active, cn('size-8 rounded-sm px-0', className));
}

export function settingsSwitchClassName(active: boolean, className?: string) {
  return cn(
    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors',
    active ? 'bg-settings-switch-on' : 'bg-settings-switch-off',
    'hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45',
    className
  );
}

export function settingsSwitchKnobClassName(active: boolean, className?: string) {
  return cn(
    'absolute size-5 rounded-full bg-settings-switch-knob shadow-marker transition-transform',
    active ? 'translate-x-[22px]' : 'translate-x-0.5',
    className
  );
}

export function settingsUtilityIconButtonClassName(active = false, className?: string) {
  return cn(
    'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent bg-transparent px-0 text-ui-md transition-colors',
    active ? 'text-settings-icon-active' : 'text-settings-icon',
    '[&>svg]:pointer-events-none [&>svg]:text-current',
    'hover:border-transparent hover:bg-transparent hover:text-settings-icon-hover',
    'active:bg-transparent active:text-settings-icon-active focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
    'disabled:pointer-events-none disabled:opacity-45',
    className
  );
}

export function settingsResetButtonClassName(className?: string) {
  return settingsUtilityIconButtonClassName(false, className);
}

export function settingsColorSwatchClassName(className?: string) {
  return cn('block size-9 rounded-sm border border-settings-control-border transition-colors', className);
}

export function settingsPaletteButtonClassName(active: boolean, className?: string) {
  return cn(
    'min-w-0 cursor-pointer rounded-sm border p-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
    active
      ? 'border-settings-control-border-hover bg-settings-control-active'
      : 'border-settings-control-border hover:border-settings-control-border-hover hover:bg-settings-control-hover',
    className
  );
}

export function settingsRangeClassName(className?: string) {
  return cn('accent-[rgb(var(--role-accent-rgb))]', className);
}

export function settingsControlValueClassName(className?: string) {
  return cn('text-right text-ui-base text-foreground/65', className);
}

export function settingsValueBoxClassName(className?: string) {
  return cn('rounded-md border border-transparent bg-settings-control px-3 py-2 text-ui-md text-foreground/75', className);
}

export function settingsReadOnlyFieldClassName(className?: string) {
  return cn(
    'flex h-9 min-w-0 items-center rounded-md border border-settings-control-border bg-settings-control px-3 text-ui-md text-foreground/70',
    className
  );
}

export function settingsSidebarBadgeClassName(className?: string) {
  return cn('shrink-0 rounded-sm border border-settings-control-border bg-settings-control px-2 py-0.5 text-ui-xs font-medium leading-5 text-foreground/62', className);
}

export function settingsSidebarItemClassName(active: boolean, className?: string) {
  return cn(
    'min-h-0 cursor-pointer gap-2.5 rounded-md border border-transparent bg-transparent px-3 py-[7px] text-ui-md leading-5 transition-colors',
    active
      ? 'bg-settings-selected font-semibold text-foreground'
      : 'text-foreground/70 hover:bg-settings-selected hover:text-foreground active:bg-settings-control-active',
    className
  );
}

export function settingsSelectableOptionClassName(active: boolean, className?: string) {
  return cn(
    'cursor-pointer rounded-md border border-transparent bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
    active
      ? 'bg-settings-selected text-foreground'
      : 'text-foreground/72 hover:bg-settings-selected hover:text-foreground',
    className
  );
}

export function settingsIconGridButtonClassName(active: boolean, className?: string) {
  return cn(
    'inline-flex aspect-square w-full items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
    active
      ? 'border-settings-control-border-hover bg-settings-control-active text-foreground/82'
      : 'border-transparent bg-settings-control/45 text-foreground/70 hover:bg-settings-control-hover hover:text-foreground',
    className
  );
}

export function settingsPickerTrackClassName(className?: string) {
  return cn('relative rounded-md', className);
}

export function SettingsGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-md bg-settings-group',
        className
      )}
    >
      {children}
    </div>
  );
}

export function SettingsControlSlot({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'inline-flex max-w-full flex-[0_0_auto] items-center justify-end gap-2 self-center max-[1080px]:w-full max-[1080px]:flex-auto max-[1080px]:justify-start',
        className
      )}
      data-settings-control-slot
    >
      {children}
    </div>
  );
}
