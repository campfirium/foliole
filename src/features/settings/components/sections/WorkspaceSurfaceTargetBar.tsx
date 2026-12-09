import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import {
  settingsSelectableOptionClassName,
  settingsSwitchClassName,
  settingsSwitchKnobClassName
} from '../../../../shared/ui';
import type { WorkspaceSurfaceTarget } from '../../model/workspaceSurfaceScope';

import { WorkspaceSurfaceToneSlider } from './WorkspaceSurfaceToneSlider';

export function WorkspaceSurfaceTargetBar(props: {
  isFollowingMain: boolean;
  onChangeFollowMain: (follow: boolean) => void;
  onChangeTarget: (target: WorkspaceSurfaceTarget) => void;
  onChangeToneShift: (value: number) => void;
  target: WorkspaceSurfaceTarget;
  toneShift: number;
}) {
  const t = useTranslation();
  const options: Array<{ label: string; value: WorkspaceSurfaceTarget }> = [
    { label: t('settings.appearance.surface.target.main'), value: 'main' },
    { label: t('settings.appearance.surface.target.feed'), value: 'feed' }
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <div
          aria-label={t('settings.appearance.surface.target.aria')}
          className="inline-flex items-center gap-1"
          role="radiogroup"
        >
          {options.map((option) => {
            const checked = props.target === option.value;
            return (
              <button
                aria-checked={checked}
                className={settingsSelectableOptionClassName(checked, 'h-8 px-3 text-sm')}
                key={option.value}
                onClick={() => props.onChangeTarget(option.value)}
                role="radio"
                type="button"
              >
                {option.label}
              </button>
            );
          })}
        </div>
        {props.target === 'feed' ? (
          <button
            aria-checked={props.isFollowingMain}
            aria-label={t('settings.appearance.surface.followMain')}
            className="inline-flex items-center gap-2 text-left"
            onClick={() => props.onChangeFollowMain(!props.isFollowingMain)}
            role="switch"
            type="button"
          >
            <span className="text-sm text-foreground/82">{t('settings.appearance.surface.followMain')}</span>
            <span aria-hidden="true" className={settingsSwitchClassName(props.isFollowingMain)}>
              <span className={settingsSwitchKnobClassName(props.isFollowingMain)} />
            </span>
          </button>
        ) : null}
      </div>
      <WorkspaceSurfaceToneSlider onChange={props.onChangeToneShift} value={props.toneShift} />
    </div>
  );
}
