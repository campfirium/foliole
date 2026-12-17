import type { Translate } from '../shared/localization/LocalizationProvider';
import type { CompanionWebLinkNotice } from '../shared/platform/companion/runtime/companionWebLinkImport';
import { confirmLargePdfDownload } from '../shared/ui/largePdfConfirmation';

import type { CompanionLargePaperPdf } from './companionWebLinkPaper';

/**
 * Asks whether to download a large PDF whose link is already saved, and when the user agrees brings it in, saying
 * so while it downloads and when it is done. Keeping only the link says nothing more.
 */
export async function offerCompanionLargePaperPdf(large: CompanionLargePaperPdf, t: Translate,
  setNotice: (notice: CompanionWebLinkNotice) => void) {
  const agreed = await confirmLargePdfDownload(large.bytes, {
    body: (size) => t('companion.webLink.largePdf.body', { size }),
    bodyUnknownSize: t('companion.webLink.largePdf.bodyUnknownSize'),
    download: t('companion.webLink.largePdf.download'),
    keepLink: t('companion.webLink.largePdf.keepLink'),
    saved: t('companion.webLink.largePdf.saved'),
    title: t('companion.webLink.largePdf.title')
  });
  if (!agreed) return;
  setNotice('largePdf.downloading');
  setNotice((await large.download()) ? 'paper_pdf' : 'largePdf.unfinished');
}
