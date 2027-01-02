import { CircleLetterN } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { useAppVersion } from '../../shared/platform/appVersion';
import {
  readWhatsNewReviewedVersion,
  selectUnseenWhatsNewReleases,
  writeWhatsNewReviewedVersion
} from '../../shared/platform/runtime/whatsNew';
import { readUpdateCheckState, subscribeUpdateCheckState } from '../../shared/platform/updateCheck';
import { ToolbarActionGroup } from '../../shared/ui';

import { closeFeedView, openWhatsNewView, useWhatsNewViewOpen } from './feed/feedViewStore';
import { WorkspaceRailTooltipButton } from './WorkspaceRailTooltipButton';
import './WorkspaceUpdateAction.css';

// One hop per launch: the toolbar can remount while Foliole keeps running.
let hoppedThisLaunch = false;

function WhatsNewButton(props: { onClick: () => void; open: boolean }) {
  const label = useTranslation()('desktop.changelog.title');
  const [hops] = useState(() => !hoppedThisLaunch);
  useEffect(() => { hoppedThisLaunch = true; }, []);
  return (
    <ToolbarActionGroup ariaLabel={label} className="w-full gap-0" fullWidth orientation="vertical">
      <div className="flex h-[var(--workspace-top-toolbar-height)] w-full items-center justify-center">
        <WorkspaceRailTooltipButton
          aria-pressed={props.open}
          // The hop is the only thing that draws attention here: no fill, not even under the pointer.
          className={`hover:bg-transparent hover:text-foreground/70 ${hops ? 'workspace-whats-new-hop' : ''}`}
          icon={<CircleLetterN aria-hidden="true" size={18} strokeWidth={1.75} />}
          label={label}
          onClick={props.onClick}
        />
      </div>
    </ToolbarActionGroup>
  );
}

/** Takes the place of the update button after an update, and stays until the reader has opened and left What's New. */
export function WorkspaceWhatsNewAction(props: { suppressed: boolean }) {
  const appVersion = useAppVersion();
  const open = useWhatsNewViewOpen();
  const [state, setState] = useState(readUpdateCheckState);
  const [reviewed, setReviewed] = useState(() => readWhatsNewReviewedVersion(appVersion, state.lastCheckedAt !== null));
  useEffect(() => subscribeUpdateCheckState(() => setState(readUpdateCheckState())), []);
  useEffect(() => {
    if (!open) return;
    writeWhatsNewReviewedVersion(appVersion);
    setReviewed(appVersion);
  }, [appVersion, open]);

  const unseen = selectUnseenWhatsNewReleases(state.cachedManifest, reviewed, appVersion).length > 0;
  // While the view is open the button is its way back, also when the list columns are hidden.
  if (!open && (!unseen || props.suppressed)) return null;
  return <WhatsNewButton onClick={open ? closeFeedView : openWhatsNewView} open={open} />;
}
