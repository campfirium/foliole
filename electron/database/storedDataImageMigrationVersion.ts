/**
 * Schema version whose upgrade moves stored inline images into attachments. Null until the remaining
 * T900 steps ship with the version bump, so no library is migrated halfway.
 */
export function storedDataImageMigrationTarget(): number | null {
  return null;
}
