import type { CapacitorCompanionDatabaseManager, CapacitorCompanionDatabaseOwner } from './capacitorCompanionDatabaseOwner';

export interface CompanionDatabaseSession {
  owner: CapacitorCompanionDatabaseOwner;
  manager: CapacitorCompanionDatabaseManager;
}

export let activeSession: CompanionDatabaseSession | null = null;

export function setActiveSession(session: CompanionDatabaseSession | null) {
  activeSession = session;
}

export function getIosCompanionDatabaseOwner() {
  if (!activeSession) throw new Error('iOS companion database owner is not ready.');
  return activeSession.owner;
}
