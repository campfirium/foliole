import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Translate } from '../../shared/localization/LocalizationProvider';
import { registerAppConfirmationHandler, type AppConfirmationOptions } from '../../shared/ui/appConfirmation';
import { useFormalImportState } from '../hooks/formalImportState';

import { applyWorkspaceImportNoticeResolution, offerLargePdf } from './useWorkspaceActivityNotice';

it('opens the imported node directly when an import notice has a node id', () => {
  const onOpenImportedTopic = vi.fn();
  const setNotice = vi.fn();

  applyWorkspaceImportNoticeResolution(
    {
      id: 1,
      message: 'Imported',
      nodeId: 'node-imported',
      tone: 'success'
    },
    onOpenImportedTopic,
    setNotice
  );

  expect(onOpenImportedTopic).toHaveBeenCalledWith('node-imported');
  expect(setNotice).toHaveBeenCalledWith(null);
});

it('keeps the import notice when there is no known imported node', () => {
  const onOpenImportedTopic = vi.fn();
  const setNotice = vi.fn();
  const notice = {
    id: 2,
    message: 'Imported to Inbox',
    nodeId: null,
    tone: 'success' as const
  };

  applyWorkspaceImportNoticeResolution(notice, onOpenImportedTopic, setNotice);

  expect(onOpenImportedTopic).not.toHaveBeenCalled();
  expect(setNotice).toHaveBeenCalledWith(notice);
});

it('opens the link note and still says why when a copied link gave no article', () => {
  const onOpenImportedTopic = vi.fn();
  const setNotice = vi.fn();
  const notice = { id: 3, message: 'Only the link was saved', nodeId: 'node-link', staysAfterOpen: true, tone: 'error' as const };

  applyWorkspaceImportNoticeResolution(notice, onOpenImportedTopic, setNotice);

  expect(onOpenImportedTopic).toHaveBeenCalledWith('node-link');
  expect(setNotice).toHaveBeenCalledWith({ ...notice, nodeId: null });
});

describe('a copied paper link whose PDF passed the prompt size', () => {
  const t = ((key: string, params?: { size?: number }) => params?.size ? `${key}:${params.size}` : key) as unknown as Translate;
  const largePdf = { bytes: 180 * 1024 * 1024, url: 'https://arxiv.org/abs/2101.00001' };
  let asked: AppConfirmationOptions[] = [];
  let answer = false;
  let unregister = () => {};
  beforeEach(() => {
    asked = [];
    unregister = registerAppConfirmationHandler(async (options) => { asked.push(options); return answer; });
    useFormalImportState.setState({ lastWebLinkFallback: null });
  });
  afterEach(() => unregister());

  function offer(run: (detail: { targetParentNodeId?: string; webLinkPdfUrl?: string }) => Promise<boolean>) {
    const setNotice = vi.fn();
    const onOpenImportedTopic = vi.fn();
    return { done: offerLargePdf({ detail: { targetParentNodeId: 'node-parent' }, id: 7, inbox: 'Inbox', largePdf,
      onOpenImportedTopic, run, setNotice, t }), onOpenImportedTopic, setNotice };
  }

  it('asks with the size and that the link is saved, and keeping the link downloads nothing', async () => {
    answer = false;
    const run = vi.fn(async () => true);
    const { done, setNotice } = offer(run);
    await done;
    expect(asked).toEqual([{
      cancelLabel: 'desktop.workspaceActivity.import.webLink.largePdf.keepLink',
      confirmLabel: 'desktop.workspaceActivity.import.webLink.largePdf.download',
      description: ['desktop.workspaceActivity.import.webLink.largePdf.body:180', 'desktop.workspaceActivity.import.webLink.largePdf.saved'],
      title: 'desktop.workspaceActivity.import.webLink.largePdf.title'
    }]);
    expect(run).not.toHaveBeenCalled();
    expect(setNotice).not.toHaveBeenCalled();
  });

  it('downloads the PDF into the same place once the user agrees, and opens it', async () => {
    answer = true;
    const run = vi.fn(async () => {
      useFormalImportState.setState({ lastWebLinkFallback: { nodeId: 'node-pdf', reason: 'paper_pdf' } });
      return true;
    });
    const { done, onOpenImportedTopic } = offer(run);
    await done;
    expect(run).toHaveBeenCalledWith({ targetParentNodeId: 'node-parent', webLinkPdfUrl: largePdf.url });
    expect(onOpenImportedTopic).toHaveBeenCalledWith('node-pdf');
  });

  it('says the link is still there when the download does not finish', async () => {
    answer = true;
    const { done, setNotice } = offer(vi.fn(async () => false));
    await done;
    expect(setNotice).toHaveBeenLastCalledWith(expect.objectContaining({
      message: 'desktop.workspaceActivity.import.webLink.largePdf.unfinished', tone: 'error' }));
  });
});
