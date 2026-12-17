import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Translate } from '../shared/localization/LocalizationProvider';
import { registerAppConfirmationHandler, type AppConfirmationOptions } from '../shared/ui/appConfirmation';

import { offerCompanionLargePaperPdf } from './companionLargePaperPdfOffer';

const t = ((key: string, params?: { size?: number }) => params?.size ? `${key}:${params.size}` : key) as unknown as Translate;
let asked: AppConfirmationOptions[] = [];
let answer = false;
let unregister = () => {};
beforeEach(() => {
  asked = [];
  unregister = registerAppConfirmationHandler(async (options) => { asked.push(options); return answer; });
});
afterEach(() => unregister());

it('asks before downloading a large PDF, and keeping the link downloads nothing', async () => {
  answer = false;
  const download = vi.fn(async () => 'node-pdf');
  const setNotice = vi.fn();
  await offerCompanionLargePaperPdf({ bytes: null, download }, t, setNotice);
  expect(asked).toEqual([{
    cancelLabel: 'companion.webLink.largePdf.keepLink', confirmLabel: 'companion.webLink.largePdf.download',
    description: ['companion.webLink.largePdf.bodyUnknownSize', 'companion.webLink.largePdf.saved'],
    title: 'companion.webLink.largePdf.title'
  }]);
  expect(download).not.toHaveBeenCalled();
  expect(setNotice).not.toHaveBeenCalled();
});

it('says it is downloading, then that the PDF came in or that the link is still there', async () => {
  answer = true;
  const setNotice = vi.fn();
  await offerCompanionLargePaperPdf({ bytes: 180 * 1024 * 1024, download: async () => 'node-pdf' }, t, setNotice);
  expect(asked[0]?.description).toEqual(['companion.webLink.largePdf.body:180', 'companion.webLink.largePdf.saved']);
  expect(setNotice.mock.calls).toEqual([['largePdf.downloading'], ['paper_pdf']]);
  setNotice.mockClear();
  await offerCompanionLargePaperPdf({ bytes: null, download: async () => null }, t, setNotice);
  expect(setNotice.mock.calls).toEqual([['largePdf.downloading'], ['largePdf.unfinished']]);
});
