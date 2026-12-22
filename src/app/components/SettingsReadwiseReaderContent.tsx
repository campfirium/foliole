import { useEffect, useState } from 'react';

import type { ReadwiseSourceMode } from '../../../lib/core/import/importManagerSettings';
import type {
  ReadwiseAutoImportPolicy,
  ReadwiseImportDestination
} from '../../../lib/core/import/readwiseAutoImportPolicy';
import { createDefaultReadwiseAutoImportPolicy } from '../../../lib/core/import/readwiseAutoImportPolicy';
import type {
  ReadwiseReaderConfig,
  ReadwiseSyncFrequency
} from '../../../lib/core/import/readwiseReaderSettings';
import type { NativeReadwiseImportRunResult } from '../../../lib/platform/nativeImportContract';
import { useActiveSyncGroup } from '../../shared/platform/external/useActiveSyncGroup';

import type { ReadwiseApiModeSettings } from './ReadwiseApiModeSettingsRows';
import { ReadwiseHostAssignmentRow, useReadwiseHostAssignment } from './ReadwiseHostAssignmentRow';
import { ReadwiseSourceModeSection } from './ReadwiseSourceModeSection';
import { useReadwiseManualSync } from './useReadwiseManualSync';

interface SettingsReadwiseReaderContentProps {
  config: ReadwiseReaderConfig;
  onRunSync?: (config: ReadwiseReaderConfig) => Promise<NativeReadwiseImportRunResult | null>;
  onSave: (config: ReadwiseReaderConfig) => void;
  onChangeSourceMode?: (mode: ReadwiseSourceMode) => void;
  onChangePolicy?: (
    field: Exclude<keyof ReadwiseAutoImportPolicy, 'version'>,
    value: ReadwiseImportDestination | string
  ) => void;
  onCommitApiPolicy?: (policy: ReadwiseAutoImportPolicy) => Promise<void> | void;
  policy?: ReadwiseAutoImportPolicy;
  readwiseSourceMode?: ReadwiseSourceMode;
  readwiseSourceModeConflict?: string[];
  readwiseApiMigrationCompleted?: boolean;
}

function ReadwiseLocalSettingsContent(props: SettingsReadwiseReaderContentProps) {
  const sync = useReadwiseManualSync({ config: props.config, onRunSync: props.onRunSync });
  const committedMode = props.readwiseSourceMode ?? 'off';
  const [sourceMode, setSourceMode] = useState(committedMode);
  useEffect(() => setSourceMode(committedMode), [committedMode]);
  const apiSettings: ReadwiseApiModeSettings = {
    config: props.config,
    onChangeFrequency: (syncFrequency: ReadwiseSyncFrequency) => props.onSave({ ...props.config, syncFrequency }),
    onSync: () => void sync.runManualSync(),
    syncDisabled: !props.onRunSync || sync.isManualSyncing,
    syncIsRunning: sync.isManualSyncing,
    syncStatus: sync.manualSyncStatus
  };
  return (
    <ReadwiseSourceModeSection
      apiMigrationCompleted={props.readwiseApiMigrationCompleted ?? false}
      committedMode={committedMode}
      conflictReasons={props.readwiseSourceModeConflict ?? []}
      apiSettings={apiSettings}
      mode={sourceMode}
      onChange={setSourceMode}
      {...(props.onChangePolicy ? { onChangePolicy: props.onChangePolicy } : {})}
      {...(props.onCommitApiPolicy ? { onCommitApiPolicy: props.onCommitApiPolicy } : {})}
      policy={props.policy ?? createDefaultReadwiseAutoImportPolicy()}
      {...(props.onChangeSourceMode ? { onCommitMode: props.onChangeSourceMode } : {})}
    />
  );
}

export function SettingsReadwiseReaderContent(props: SettingsReadwiseReaderContentProps) {
  const hostAssignment = useReadwiseHostAssignment();
  const hasActiveSyncGroup = useActiveSyncGroup();
  if (hasActiveSyncGroup && hostAssignment.assignment?.is_active === false &&
      (hostAssignment.assignment.active_host_name !== null ||
        hostAssignment.assignment.activation_blocked_reason === 'guard-history' ||
        (hostAssignment.assignment.legacy_unassigned &&
          hostAssignment.assignment.activation_blocked_reason !== 'connection-unavailable'))) {
    return (
      <>
        <ReadwiseHostAssignmentRow
          assignment={hostAssignment.assignment}
          error={hostAssignment.error}
          onActivate={() => void hostAssignment.activate()}
          pending={hostAssignment.pending}
        />
      </>
    );
  }
  return <ReadwiseLocalSettingsContent {...props} />;
}
