export interface NativeReadwiseWorkgroupHost {
  host_name: string;
  platform: string | null;
}

/** A pending handoff waits for another computer to stop, or for this one to receive the group's settings. */
export type NativeReadwiseHandoffWait = 'device' | 'settings';

export interface NativeReadwiseHostAssignment {
  active_host_name: string | null;
  active_device_identity_key: string | null;
  active_owner_epoch: number;
  current_host_name: string;
  current_device_identity_key: string | null;
  hosts: NativeReadwiseWorkgroupHost[];
  is_active: boolean;
  legacy_unassigned: boolean;
  handoff_pending: boolean;
  /** Present only while a handoff is pending. */
  handoff_waiting_for?: NativeReadwiseHandoffWait;
  activation_blocked_reason:
    | 'handoff-required' | 'handoff-in-progress' | 'group-quiescence-required'
    | 'connection-unavailable' | 'guard-unavailable' | 'guard-history' | null;
}

export interface NativeReadwiseJoinDecision {
  kind: 'none' | 'waiting' | 'choose' | 'switching';
  devices: Array<{ device_id: string; device_name: string }>;
  reason?: string;
}
