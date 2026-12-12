import type { CapacitorCompanionDatabaseOwner } from './capacitorCompanionDatabaseOwner';
import type { CompanionReadIntents } from './companionReadIntents';

export const readIntentOwners = new WeakMap<CapacitorCompanionDatabaseOwner, Promise<CompanionReadIntents>>();

export async function closeCompanionReadIntents(owner: CapacitorCompanionDatabaseOwner) {
  const engine = await readIntentOwners.get(owner);
  if (engine) await engine.close();
}
