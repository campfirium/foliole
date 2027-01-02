import { CircleArrowDown, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  readDesktopUpdateState,
  subscribeDesktopUpdateState
} from '../../shared/platform/desktopUpdate';
import { useDemoRuntimeState } from '../../shared/platform/runtime/demoRuntime';
import { ToolbarActionGroup } from '../../shared/ui';
import { useDesktopUpdateSyncGate } from '../../shared/ui/useDesktopUpdateSyncGate';


import { WorkspaceRailTooltipButton } from './WorkspaceRailTooltipButton';
import { WorkspaceWhatsNewAction } from './WorkspaceWhatsNewAction';
import './WorkspaceUpdateAction.css';

const UPDATE_REMINDER_INTERVAL_MS = 60 * 1000;
const UPDATE_BUTTON_CLASS_NAME =
  'workspace-update-action workspace-update-action-nudge';

export function WorkspaceUpdateAction() {
  const t = useTranslation();
  const { isDemo } = useDemoRuntimeState();
  const [state, setState] = useState(readDesktopUpdateState);
  const [nudgeSequence, setNudgeSequence] = useState(0);
  const gate = useDesktopUpdateSyncGate(state.version, state.phase === 'ready');

  useEffect(() => subscribeDesktopUpdateState(() => setState(readDesktopUpdateState())), []);
  useEffect(() => {
    if (state.phase !== 'ready') return undefined;
    const interval = window.setInterval(
      () => setNudgeSequence((sequence) => sequence + 1),
      UPDATE_REMINDER_INTERVAL_MS
    );
    return () => window.clearInterval(interval);
  }, [state.phase, state.version]);
  const visible = (state.phase === 'ready' || state.phase === 'restarting') && !gate.hidden;

  const restarting = state.phase === 'restarting';
  const restartFailed = state.phase === 'ready' && state.errorCode?.startsWith('install-');
  const label = t(restarting
    ? 'desktop.workspace.restarting'
    : restartFailed ? 'desktop.workspace.restartFailed' : 'desktop.workspace.restartAndUpdate');
  const updateButton = visible ? (
    <ToolbarActionGroup ariaLabel={label} className="w-full gap-0" fullWidth orientation="vertical">
      <div className="flex h-[var(--workspace-top-toolbar-height)] w-full items-center justify-center">
        <WorkspaceRailTooltipButton
          className={gate.dim && !restarting ? `${UPDATE_BUTTON_CLASS_NAME} workspace-update-action-dim` : UPDATE_BUTTON_CLASS_NAME}
          data-nudge-sequence={nudgeSequence}
          disabled={restarting}
          forceTooltipOpen={restarting}
          icon={restarting
            ? <LoaderCircle aria-hidden="true" className="animate-spin" size={18} strokeWidth={1.75} />
            : <CircleArrowDown aria-hidden="true" size={18} strokeWidth={1.75} />}
          key={`${state.version ?? 'ready'}-${nudgeSequence}`}
          label={label}
          onClick={restarting ? undefined : () => void gate.onInstallClick()}
        />
      </div>
    </ToolbarActionGroup>
  ) : null;
  return <>{updateButton}{isDemo ? null : <WorkspaceWhatsNewAction suppressed={visible} />}</>;
}
