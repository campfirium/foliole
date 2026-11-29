/** Schema version whose desktop upgrade moves stored inline images into attachments. */
export function storedDataImageMigrationTarget() {
  return 206;
}

export function needsStoredDataImageMigration(version: number) {
  return version > 0 && version < storedDataImageMigrationTarget();
}
