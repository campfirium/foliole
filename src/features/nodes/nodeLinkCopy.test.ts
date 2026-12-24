import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Translate } from '../../shared/localization/LocalizationProvider';
import { translate } from '../../shared/localization/translations';
import * as demoRuntime from '../../shared/platform/runtime/demoRuntime';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

import { copyNodeLink, resolveCopyableNodeLink } from './nodeLinkCopy';

vi.mock('../../shared/ui/AppRuntimeNotice', () => ({ showAppRuntimeNotice: vi.fn() }));

const t: Translate = (key, params) => translate('en', key, params);
const writeText = vi.fn();

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  vi.mocked(showAppRuntimeNotice).mockReset();
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('copies only the link and says so', async () => {
  await copyNodeLink('node-1', t);

  expect(writeText).toHaveBeenCalledExactlyOnceWith('foliole://node/node-1');
  expect(showAppRuntimeNotice).toHaveBeenCalledExactlyOnceWith('Foliole link copied. Paste it to an agent to read this content.', 'success');
});

it('reports a failed copy instead of claiming success', async () => {
  writeText.mockRejectedValue(new Error('denied'));

  await copyNodeLink('node-1', t);

  expect(showAppRuntimeNotice).toHaveBeenCalledExactlyOnceWith('Could not copy the Foliole link.', 'error');
});

it('has no link for built-in places, missing content or the web Demo', async () => {
  for (const id of ['special-home', 'special-inbox', 'special-trash', 'special-virtual-root', 'special-virtual-removed', null]) {
    expect(resolveCopyableNodeLink(id), String(id)).toBeNull();
  }
  vi.spyOn(demoRuntime, 'getDemoRuntimeState').mockReturnValue({ ...demoRuntime.getDemoRuntimeState(), isDemo: true });
  expect(resolveCopyableNodeLink('node-1')).toBeNull();
  await copyNodeLink('node-1', t);
  expect(writeText).not.toHaveBeenCalled();
});
