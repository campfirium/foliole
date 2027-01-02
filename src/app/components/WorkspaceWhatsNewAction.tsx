import { CircleLetterN } from 'lucide-react';
import { useEffect, useState } from 'react';

import { SettingsUpdateReleaseNotes } from '../../features/settings/components/sections/SettingsUpdateReleaseNotes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { useAppVersion } from '../../shared/platform/appVersion';
import { openFolioleReleaseLink } from '../../shared/platform/releaseLinks';
import {
  readWhatsNewReviewedVersion,
  selectUnseenWhatsNewReleases,
  writeWhatsNewReviewedVersion
} from '../../shared/platform/runtime/whatsNew';
import { loadReleaseNotesSince, readUpdateCheckState, subscribeUpdateCheckState } from '../../shared/platform/updateCheck';
import { ToolbarActionGroup } from '../../shared/ui';

import { WorkspaceRailTooltipButton } from './WorkspaceRailTooltipButton';
import './WorkspaceUpdateAction.css';

// One hop per launch: the toolbar can remount while Foliole keeps running.
let hoppedThisLaunch = false;

function WhatsNewButton(props: { onClick: () => void }) {
  const label = useTranslation()('desktop.workspace.whatsNew');
  const [hops] = useState(() => !hoppedThisLaunch);
  useEffect(() => { hoppedThisLaunch = true; }, []);
  return (
    <ToolbarActionGroup ariaLabel={label} className="w-full gap-0" fullWidth orientation="vertical">
      <div className="flex h-[var(--workspace-top-toolbar-height)] w-full items-center justify-center">
        <WorkspaceRailTooltipButton
          {...(hops ? { className: 'workspace-whats-new-hop' } : {})}
          icon={<CircleLetterN aria-hidden="true" size={18} strokeWidth={1.75} />}
          label={label}
          onClick={props.onClick}
        />
      </div>
    </ToolbarActionGroup>
  );
}

/** Takes the place of the update button after an update, and stays until the reader opens it. */
export function WorkspaceWhatsNewAction(props: { suppressed: boolean }) {
  const appVersion = useAppVersion();
  const [state, setState] = useState(readUpdateCheckState);
  const [reviewed, setReviewed] = useState(() => readWhatsNewReviewedVersion(appVersion, state.lastCheckedAt !== null));
  const [notesSince, setNotesSince] = useState(reviewed);
  const [open, setOpen] = useState(false);
  useEffect(() => subscribeUpdateCheckState(() => setState(readUpdateCheckState())), []);

  const handleClick = async () => {
    const hasNotes = await loadReleaseNotesSince(reviewed, appVersion);
    if (hasNotes) {
      setNotesSince(reviewed);
      setOpen(true);
    } else {
      await openFolioleReleaseLink('releases');
    }
    writeWhatsNewReviewedVersion(appVersion);
    setReviewed(appVersion);
  };

  const unseen = selectUnseenWhatsNewReleases(state.cachedManifest, reviewed, appVersion).length > 0;
  return (
    <>
      {unseen && !props.suppressed ? <WhatsNewButton onClick={() => void handleClick()} /> : null}
      <SettingsUpdateReleaseNotes currentVersion={appVersion} onOpenChange={setOpen} open={open} sinceVersion={notesSince} state={state} />
    </>
  );
}
