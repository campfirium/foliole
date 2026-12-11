import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import { settingsControlValueClassName, settingsRangeClassName } from '../../../../shared/ui';
import {
  WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT,
  WORKSPACE_SURFACE_TONE_SHIFT_MAX,
  WORKSPACE_SURFACE_TONE_SHIFT_MIN,
  WORKSPACE_SURFACE_TONE_SHIFT_STEP,
  intensityToToneShift,
  toneShiftToIntensity
} from '../../model/workspaceSurfaceToneAdjust';

// The slider runs in intensity (+ stronger, − lighter), the reverse of the stored tone shift.
const INTENSITY_MIN = toneShiftToIntensity(WORKSPACE_SURFACE_TONE_SHIFT_MAX);
const INTENSITY_MAX = toneShiftToIntensity(WORKSPACE_SURFACE_TONE_SHIFT_MIN);
const INTENSITY_DEFAULT = toneShiftToIntensity(WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT);
const ZERO_TICK_PERCENT = ((INTENSITY_DEFAULT - INTENSITY_MIN) / (INTENSITY_MAX - INTENSITY_MIN)) * 100;

function formatIntensityValue(value: number) {
  return value > 0 ? `+${value}%` : `${value}%`;
}

export function WorkspaceSurfaceToneSlider(props: {
  disabled?: boolean;
  onChange: (value: number) => void;
  value: number;
}) {
  const t = useTranslation();

  return (
    <div className="inline-flex shrink-0 items-center gap-2">
      <span className="shrink-0 text-xs text-foreground/64">{t('settings.appearance.surface.toneShift.title')}</span>
      <div className="relative inline-flex w-20 items-center sm:w-24">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-divider"
          style={{ left: `${ZERO_TICK_PERCENT}%` }}
        />
        <input
          aria-label={t('settings.appearance.surface.toneShift.aria')}
          className={settingsRangeClassName('relative z-surface w-full')}
          disabled={props.disabled}
          max={INTENSITY_MAX}
          min={INTENSITY_MIN}
          onChange={(event) => props.onChange(intensityToToneShift(Number(event.target.value)))}
          onDoubleClick={() => props.onChange(WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT)}
          step={WORKSPACE_SURFACE_TONE_SHIFT_STEP}
          title={t('settings.appearance.surface.toneShift.doubleClickReset')}
          type="range"
          value={toneShiftToIntensity(props.value)}
        />
      </div>
      <span className={settingsControlValueClassName('min-w-[2.5rem]')}>
        {formatIntensityValue(toneShiftToIntensity(props.value))}
      </span>
    </div>
  );
}
