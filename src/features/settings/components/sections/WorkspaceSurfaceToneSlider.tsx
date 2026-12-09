import { RotateCcw } from 'lucide-react';

import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import {
  settingsControlValueClassName,
  settingsRangeClassName,
  settingsUtilityIconButtonClassName
} from '../../../../shared/ui';
import {
  WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT,
  WORKSPACE_SURFACE_TONE_SHIFT_MAX,
  WORKSPACE_SURFACE_TONE_SHIFT_MIN,
  WORKSPACE_SURFACE_TONE_SHIFT_STEP
} from '../../model/workspaceSurfaceToneAdjust';

function formatToneShiftLabel(value: number) {
  if (value > 0) {
    return `+${value}%`;
  }
  return `${value}%`;
}

export function WorkspaceSurfaceToneSlider(props: {
  disabled?: boolean;
  onChange: (value: number) => void;
  value: number;
}) {
  const t = useTranslation();
  const isDefault = props.value === WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-medium text-foreground">{t('settings.appearance.surface.toneShift.title')}</span>
          <button
            aria-label={t('settings.appearance.surface.toneShift.reset')}
            className={settingsUtilityIconButtonClassName(false, 'size-7 rounded-sm px-0')}
            disabled={props.disabled || isDefault}
            onClick={() => props.onChange(WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT)}
            type="button"
          >
            <RotateCcw aria-hidden="true" className="text-current" size={14} strokeWidth={1.9} />
          </button>
        </div>
        <span className={settingsControlValueClassName('min-w-[3.25rem]')}>
          {formatToneShiftLabel(props.value)}
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        <span className="shrink-0 text-xs text-foreground/58">{t('settings.appearance.surface.toneShift.richer')}</span>
        <input
          aria-label={t('settings.appearance.surface.toneShift.aria')}
          className={settingsRangeClassName('flex-1')}
          disabled={props.disabled}
          max={WORKSPACE_SURFACE_TONE_SHIFT_MAX}
          min={WORKSPACE_SURFACE_TONE_SHIFT_MIN}
          onChange={(event) => props.onChange(Number(event.target.value))}
          step={WORKSPACE_SURFACE_TONE_SHIFT_STEP}
          type="range"
          value={props.value}
        />
        <span className="shrink-0 text-xs text-foreground/58">{t('settings.appearance.surface.toneShift.lighter')}</span>
      </div>
    </div>
  );
}
