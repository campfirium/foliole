import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import { settingsSelectableOptionClassName, settingsUtilityIconButtonClassName } from '../../../../shared/ui';
import type { WorkspaceSurfaceTarget } from '../../model/workspaceSurfaceScope';

import { WorkspaceSurfaceToneSlider } from './WorkspaceSurfaceToneSlider';

function SplitChainIcon(props: { linked: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="size-[15px] shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.9}
      viewBox="0 0 24 24"
    >
      {props.linked ? (
        <>
          <path d="M9.5 16.5H7.5a4.5 4.5 0 0 1 0-9h2" />
          <path d="M14.5 7.5h2a4.5 4.5 0 0 1 0 9h-2" />
          <line x1="8.5" x2="15.5" y1="12" y2="12" />
        </>
      ) : (
        <>
          <path d="M8.5 16.5H6a4.5 4.5 0 0 1 0-9h2.5" />
          <path d="M15.5 7.5H18a4.5 4.5 0 0 1 0 9h-2.5" />
        </>
      )}
    </svg>
  );
}

export function WorkspaceSurfaceTargetBar(props: {
  isFollowingMain: boolean;
  onChangeTarget: (target: WorkspaceSurfaceTarget) => void;
  onChangeToneShift: (value: number) => void;
  onToggleLink: () => void;
  target: WorkspaceSurfaceTarget;
  toneShift: number;
}) {
  const t = useTranslation();
  const linked = props.isFollowingMain;
  const linkLabel = linked ? t('settings.appearance.surface.unlinkFeed') : t('settings.appearance.surface.linkFeed');
  const linkTone = linked ? 'text-foreground/75 hover:text-foreground' : 'text-foreground/38 hover:text-foreground/75';
  const feedActive = !linked && props.target === 'feed';

  return (
    <div className="flex items-center justify-between gap-2 min-w-0">
      <div aria-label={t('settings.appearance.surface.target.aria')} className="inline-flex shrink-0 items-center gap-0.5" role="radiogroup">
        <button
          aria-checked={props.target === 'main'}
          className={settingsSelectableOptionClassName(props.target === 'main', 'h-7 px-2.5 text-xs')}
          onClick={() => props.onChangeTarget('main')}
          role="radio"
          type="button"
        >
          {t('settings.appearance.surface.target.main')}
        </button>
        <button
          aria-label={linkLabel}
          aria-pressed={linked}
          className={settingsUtilityIconButtonClassName(false, `size-7 rounded-sm px-0 border-transparent bg-transparent ${linkTone}`)}
          onClick={props.onToggleLink}
          title={linkLabel}
          type="button"
        >
          <SplitChainIcon linked={linked} />
        </button>
        <button
          aria-checked={feedActive}
          className={settingsSelectableOptionClassName(feedActive, `h-7 px-2.5 text-xs ${linked ? 'opacity-40' : ''}`)}
          disabled={linked}
          onClick={() => props.onChangeTarget('feed')}
          role="radio"
          title={linked ? t('settings.appearance.surface.feedLockedHint') : undefined}
          type="button"
        >
          {t('settings.appearance.surface.target.feed')}
        </button>
      </div>
      <WorkspaceSurfaceToneSlider onChange={props.onChangeToneShift} value={props.toneShift} />
    </div>
  );
}
