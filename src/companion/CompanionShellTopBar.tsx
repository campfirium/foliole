import { createContext, useContext, type ComponentProps } from 'react';

import { CompanionSyncInlineStatus } from './CompanionSyncInlineStatus';
import { CompanionSyncMenuContext } from './CompanionSyncMenuRow';
import { CompanionTopBar } from './CompanionTopBar';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

export function CompanionShellTopBar(props: {
  onOpenSyncSettings(): void;
  topBarProps: Omit<ComponentProps<typeof CompanionTopBar>, 'statusSlot' | 'visible'>;
  workspaceSync: ReturnType<typeof useCompanionWorkspaceSync>;
}) {
  return (
    <CompanionSyncMenuContext.Provider value={props.workspaceSync}>
      <CompanionTopBar
        {...props.topBarProps}
        statusSlot={(
          <CompanionSyncInlineStatus
            onOpenSyncSettings={props.onOpenSyncSettings}
            workspaceSync={props.workspaceSync}
          />
        )}
        visible
      />
    </CompanionSyncMenuContext.Provider>
  );
}

/** Set by the shell for a page that draws the top bar itself, because its actions depend on its own state. */
export const CompanionPageTopBarContext = createContext<Omit<ComponentProps<typeof CompanionShellTopBar>, 'topBarProps'> | null>(null);

export function CompanionPageTopBar(props: ComponentProps<typeof CompanionShellTopBar>['topBarProps']) {
  const shell = useContext(CompanionPageTopBarContext);
  return shell ? <CompanionShellTopBar {...shell} topBarProps={props} /> : <CompanionTopBar {...props} visible />;
}
