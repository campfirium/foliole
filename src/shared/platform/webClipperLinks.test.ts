import { expect, it } from 'vitest';

import { webClipperDownloadUrl } from './webClipperLinks';

it('opens the Download page in the app language', () => {
  expect(webClipperDownloadUrl('en')).toBe('https://foliole.app/download/#web-clipper');
  expect(webClipperDownloadUrl('zh-Hans')).toBe('https://foliole.app/zh-hans/download/#web-clipper');
  expect(webClipperDownloadUrl('pt-BR')).toBe('https://foliole.app/pt/download/#web-clipper');
});
