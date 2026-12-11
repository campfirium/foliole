import { parseCanonicalAttachmentStorageKey } from '../../../../lib/platform/attachmentResource';
import { toDemoStaticAssetUrl } from '../attachmentResources';
import { getDemoAttachmentStore } from '../runtime/demoAttachmentStore';

/** The Demo's stored or bundled bytes for an attachment, for actions such as copying or saving an image. */
export async function readDemoAttachmentBlob(storageKey: string): Promise<Blob | null> {
  if (!parseCanonicalAttachmentStorageKey(storageKey)) return null;
  const stored = await getDemoAttachmentStore().get(storageKey);
  if (stored) return stored;
  try {
    const response = await fetch(toDemoStaticAssetUrl(storageKey));
    // A dev or static host may answer a missing file with the app page instead of a 404.
    const blob = response.ok ? await response.blob() : null;
    return blob && !blob.type.startsWith('text/html') ? blob : null;
  } catch {
    return null;
  }
}
