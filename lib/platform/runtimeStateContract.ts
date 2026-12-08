/** Host state a renderer reads again when told it changed; the event carries no state of its own. */
export type RuntimeStateTopic = 'database-upgrade' | 'foreground-time' | 'pdf-index' | 'feed' | 'support-log' | 'system-resumed';

export interface RuntimeStateChange {
  topic: RuntimeStateTopic;
}
