import { createTrackedDesktopSourceFingerprint } from '../import/fingerprint.js';
import { hashText } from '../sync/syncNodeResolution.js';

/**
 * The identities a Readwise import derives from its connection, computable on every host. The desktop
 * importer's own formulas must stay equal to these.
 */
export function readwiseAnnotationNodeIdFor(connectionRef: string, remoteId: string) {
  return `node-readwise-${hashText(`${connectionRef}\u001f${remoteId}`).slice(0, 32)}`;
}

export function readwiseExternalDocumentIdFor(connectionRef: string, documentId: string) {
  return `readwise-remote:${hashText(`${connectionRef}\u001f${documentId}`).slice(0, 32)}`;
}

export function readwiseSourceFingerprintFor(connectionRef: string, documentId: string) {
  return createTrackedDesktopSourceFingerprint(`readwise/api/${connectionRef}/${documentId}`);
}
