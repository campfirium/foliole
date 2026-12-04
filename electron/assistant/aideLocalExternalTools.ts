import { sliceAideMaterialText } from '../../lib/core/assistant/aideMaterialText.js';
import { readExternalDocumentText } from '../database/externalDocumentText.js';

import type { AideLocalToolHandler } from './aideLocalReadTools.js';

// External documents are files and imported sources outside the library's topics that Foliole indexes for search.
export const AIDE_LOCAL_EXTERNAL_TOOLS: Record<string, AideLocalToolHandler> = {
  read_external_document: async (args) => {
    const document = await readExternalDocumentText(String(args.path));
    if (!document) return { ok: false, payload: { error: 'not_found', message: 'No External document has that path.' } };
    const { content, ...described } = document;
    const segment = sliceAideMaterialText(content, typeof args.offset === 'number' ? args.offset : 0,
      typeof args.length === 'number' ? args.length : undefined);
    return { ok: true, payload: { document: { ...described, ...segment } } };
  }
};
