import { CirclePlus, X } from 'lucide-react';
import { Fragment, useEffect, useId, useRef } from 'react';

import { formatSerializedShortcutDisplayLabel } from '../../../shared/commands/shortcutDisplay';
import { cn } from '../../../shared/lib/utils';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import {
  settingsHotkeyChipClassName,
  settingsHotkeyChipClearClassName,
  settingsHotkeyRowClassName,
  settingsResetButtonClassName
} from '../../../shared/ui';
import type { HotkeySettingItem } from '../model/hotkeySettings';

import { joinShortcutLabels, type HotkeySlot, type useHotkeySectionModel } from './HotkeySettingsSectionModel';

const HOTKEY_ICON_BUTTON_CLASS_NAME = settingsResetButtonClassName('size-8');
const MAC_SHORTCUT_SYMBOL_PATTERN = /[⌃⌥⇧⌘⌫↩⎋←↑→↓]/;

function macShortcutTextClassName(label: string) {
  return MAC_SHORTCUT_SYMBOL_PATTERN.test(label)
    ? 'bg-transparent font-sans text-ui-lg font-normal text-foreground/70'
    : undefined;
}

function macShortcutClearClassName(label: string) {
  return MAC_SHORTCUT_SYMBOL_PATTERN.test(label)
    ? 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
    : undefined;
}

interface HotkeyRowProps {
  focusConfigure: boolean;
  item: HotkeySettingItem;
  message: string | undefined;
  recordingSlot: HotkeySlot | undefined;
  onBeginRecording: (commandId: string, slot: HotkeySlot) => void;
  onClearShortcut: (commandId: string, slot: HotkeySlot) => void;
}

function conflictClassName(item: HotkeySettingItem) {
  if (item.conflictSeverity === 'error') return 'text-error';
  if (item.conflictSeverity === 'warning') return 'text-amber-700';
  return 'text-foreground/55';
}

function HotkeyChip(props: {
  ariaLabel: string;
  commandId: string;
  isRecording: boolean;
  label: string;
  shouldFocus: boolean;
  slot: HotkeySlot;
  onBeginRecording: HotkeyRowProps['onBeginRecording'];
  onClearShortcut: HotkeyRowProps['onClearShortcut'];
}) {
  const t = useTranslation();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const displayLabel = props.isRecording ? t('settings.hotkeys.recording') : props.label || t('settings.hotkeys.blank');
  const chipState = props.isRecording ? 'recording' : props.label ? 'assigned' : 'empty';

  useEffect(() => {
    if (props.isRecording || props.shouldFocus) buttonRef.current?.focus();
  }, [props.isRecording, props.shouldFocus]);

  return (
    <span className={settingsHotkeyChipClassName(chipState, macShortcutTextClassName(displayLabel))} data-hotkey-recording={props.isRecording ? 'true' : undefined}>
      <button aria-label={props.ariaLabel} className="min-w-0 cursor-pointer truncate focus-visible:outline-none" onClick={() => props.onBeginRecording(props.commandId, props.slot)} ref={buttonRef} type="button">
        {displayLabel}
      </button>
      {props.label && !props.isRecording ? (
        <button aria-label={t('settings.hotkeys.clearShortcut', { label: props.ariaLabel })} className={settingsHotkeyChipClearClassName(macShortcutClearClassName(displayLabel))} onClick={() => props.onClearShortcut(props.commandId, props.slot)} type="button">
          <X aria-hidden="true" size={12} strokeWidth={2} />
        </button>
      ) : null}
    </span>
  );
}

function HotkeyDisplayChip(props: { label: string }) {
  return (
    <span className={settingsHotkeyChipClassName('assigned', macShortcutTextClassName(props.label))}>
      <span className="min-w-0 truncate">{props.label}</span>
    </span>
  );
}

function getDisplayEntries(item: HotkeySettingItem) {
  if (item.shortcutDisplayEntries?.length) return item.shortcutDisplayEntries;
  return [
    item.primaryShortcutLabel ? { label: formatSerializedShortcutDisplayLabel(item.primaryShortcutLabel), slot: 'primary' as const } : null,
    item.secondaryShortcutLabel ? { label: formatSerializedShortcutDisplayLabel(item.secondaryShortcutLabel), slot: 'secondary' as const } : null
  ].filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
}

function HotkeyRow(props: HotkeyRowProps) {
  const t = useTranslation();
  const addSlot: HotkeySlot = props.item.primaryShortcutLabel ? 'secondary' : 'primary';
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const displayEntries = [...getDisplayEntries(props.item)];
  if (props.recordingSlot && !displayEntries.some((entry) => entry.slot === props.recordingSlot)) {
    displayEntries.push({ label: '', slot: props.recordingSlot });
  }
  const editableEntryIndex = displayEntries.findIndex((entry) => entry.slot === 'primary' || entry.slot === 'secondary');

  useEffect(() => {
    if (props.focusConfigure && editableEntryIndex < 0) addButtonRef.current?.focus();
  }, [editableEntryIndex, props.focusConfigure]);

  return (
    <div className={settingsHotkeyRowClassName()} role="listitem">
      <div className="min-w-0">
        <div className="truncate text-[0.95rem] text-foreground">{props.item.title}</div>
        {props.item.conflictMessage ? <div className={cn('mt-0.5 truncate text-sm', conflictClassName(props.item))}>{props.item.conflictMessage}</div> : null}
      </div>
      <div className="flex min-w-0 items-center justify-end gap-1.5">
        {displayEntries.map((entry, index) => (
          <Fragment key={`${entry.slot}-${entry.label}`}>
            {index > 0 ? <span className="text-foreground/45">,</span> : null}
            {entry.slot === 'primary' || entry.slot === 'secondary' ? (
              <HotkeyChip
                ariaLabel={t(entry.slot === 'primary' ? 'settings.hotkeys.primaryShortcutFor' : 'settings.hotkeys.secondaryShortcutFor', { title: props.item.title })}
                commandId={props.item.commandId}
                isRecording={props.recordingSlot === entry.slot}
                label={entry.label}
                onBeginRecording={props.onBeginRecording}
                onClearShortcut={props.onClearShortcut}
                shouldFocus={props.focusConfigure && index === editableEntryIndex}
                slot={entry.slot}
              />
            ) : <HotkeyDisplayChip label={entry.label} />}
          </Fragment>
        ))}
        {!props.item.secondaryShortcutLabel ? (
          <button aria-label={t('settings.hotkeys.addShortcut', { title: props.item.title })} className={HOTKEY_ICON_BUTTON_CLASS_NAME} onClick={() => props.onBeginRecording(props.item.commandId, addSlot)} ref={addButtonRef} type="button">
            <CirclePlus aria-hidden="true" size={17} strokeWidth={1.9} />
          </button>
        ) : null}
        {props.message ? <p className="max-w-56 text-right text-[0.8rem] text-error">{props.message}</p> : null}
      </div>
    </div>
  );
}

function groupBySection(items: HotkeySettingItem[], fallbackSection: string) {
  const groups = new Map<string, HotkeySettingItem[]>();
  for (const item of items) {
    const section = item.section ?? fallbackSection;
    const group = groups.get(section);
    if (group) group.push(item);
    else groups.set(section, [item]);
  }
  return [...groups.entries()].map(([section, sectionItems]) => ({ section, items: sectionItems }));
}

export function HotkeyList(props: { items: HotkeySettingItem[]; model: ReturnType<typeof useHotkeySectionModel> }) {
  const t = useTranslation();
  const headingIdPrefix = useId();
  return (
    <div aria-label={t('settings.hotkeys.commandList')} role="group">
      {groupBySection(props.items, t('settings.hotkeys.otherSection')).map((group, groupIndex) => {
        const headingId = `${headingIdPrefix}-${groupIndex}`;
        return (
          <section aria-labelledby={headingId} key={group.section}>
            <h3 className="sticky top-0 z-surface bg-settings-group px-5 pb-1.5 pt-5 text-ui-sm font-medium text-foreground/55" id={headingId}>{group.section}</h3>
            <HotkeyGroupRows items={group.items} model={props.model} />
          </section>
        );
      })}
      {!props.items.length ? <p className="border-t border-settings-divider/55 px-5 py-4 text-foreground/65">{t('settings.hotkeys.empty')}</p> : null}
    </div>
  );
}

function HotkeyGroupRows(props: { items: HotkeySettingItem[]; model: ReturnType<typeof useHotkeySectionModel> }) {
  return (
    <div role="list">
      {props.items.map((item) => {
        const draft = props.model.draftById[item.commandId];
        const hasDraftChange = Boolean(draft && (draft.primary !== item.primaryShortcutLabel || draft.secondary !== item.secondaryShortcutLabel));
        const displayItem = hasDraftChange ? {
          ...item,
          primaryShortcutLabel: draft!.primary,
          secondaryShortcutLabel: draft!.secondary,
          shortcutSummaryLabel: joinShortcutLabels(draft!.primary, draft!.secondary),
          shortcutDisplayEntries: [
            draft!.primary ? { label: formatSerializedShortcutDisplayLabel(draft!.primary), slot: 'primary' as const } : null,
            draft!.secondary ? { label: formatSerializedShortcutDisplayLabel(draft!.secondary), slot: 'secondary' as const } : null
          ].filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
        } : item;
        return (
          <HotkeyRow
            focusConfigure={props.model.targetCommandId === item.commandId}
            item={displayItem}
            key={item.commandId}
            message={props.model.messageById[item.commandId]}
            onBeginRecording={props.model.beginRecording}
            onClearShortcut={props.model.clearShortcut}
            recordingSlot={props.model.recording?.commandId === item.commandId ? props.model.recording.slot : undefined}
          />
        );
      })}
    </div>
  );
}
