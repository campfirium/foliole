import type { ElectronApplication } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

// Real 64x64 SVT-AV1 AVIF and 8x6 BMP payloads encoded with ffmpeg.
const AVIF_BASE64 =
  'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAlAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAABAAAAAQAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAtbWRhdAoLAgAABVV//Gr5gEAyFhAAugIIIEEBAAAIAJXPS36DnqdTZEA=';
const BMP_BASE64 =
  'Qk3GAAAAAAAAADYAAAAoAAAACAAAAAYAAAABABgAAAAAAJAAAAAAAAAAAAAAAAAAAAAAAAAAAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8A';

const AVIF_URL = 'https://cdn.example.test/images/screenshot@2x.avif';
const BMP_URL = 'https://cdn.example.test/images/diagram.bmp';

async function installRemoteFixtureTransport(app: ElectronApplication, offline = false) {
  await app.evaluate((_electron, input) => {
    const moduleApi = process.getBuiltinModule('module');
    const pathApi = process.getBuiltinModule('path');
    if (!moduleApi || !pathApi) throw new Error('Node built-ins unavailable.');
    const require = moduleApi.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const pipeline = require(pathApi.join(process.cwd(), 'dist/electron/attachments/remoteImagePipeline.js'));
    pipeline.resetRemoteImagePipelineForTests();
    pipeline.configureRemoteImagePipelineCacheRoot(pathApi.join(
      process.cwd(), '.tmp', 'desktop-acceptance', `avif-bmp-${process.pid}-${Date.now()}`
    ));
    if (input.offline) {
      pipeline.configureRemoteImageFetchTransportForTests(async () => {
        throw new Error('offline');
      });
      return;
    }
    const avifBytes = Uint8Array.from(Buffer.from(input.avifBase64, 'base64'));
    const bmpBytes = Uint8Array.from(Buffer.from(input.bmpBase64, 'base64'));
    pipeline.configureRemoteImageFetchTransportForTests(async (sourceUrl: string) => {
      if (sourceUrl === input.avifUrl) {
        return new Response(avifBytes, { headers: { 'content-type': 'image/avif' }, status: 200 });
      }
      if (sourceUrl === input.bmpUrl) {
        return new Response(bmpBytes, { headers: { 'content-type': 'image/bmp' }, status: 200 });
      }
      return new Response(null, { status: 404 });
    });
  }, { avifBase64: AVIF_BASE64, avifUrl: AVIF_URL, bmpBase64: BMP_BASE64, bmpUrl: BMP_URL, offline });
}

test('renders remote AVIF and BMP images and localizes them into canonical offline attachments', async (
  { desktopApp, desktopWindow }
) => {
  await expectWorkspaceShell(desktopWindow);
  await installRemoteFixtureTransport(desktopApp, false);

  await desktopWindow.evaluate(async ({ avifUrl, bmpUrl }) => {
    window.localStorage.setItem('foliole-auto-localize-remote-images', 'false');
    await window.__folioleWorkspaceDebug?.seedNodes?.([
      { content: `![AvifRemote](${avifUrl})\n\n![BmpRemote](${bmpUrl})`, id: 'remote-only-avif-bmp', kind: 'topic', title: 'Remote preview' },
      { content: `![AvifLocal](${avifUrl})\n\n![BmpLocal](${bmpUrl})`, id: 'localize-avif-bmp', kind: 'topic', title: 'Localized preview' },
      { content: 'Other article', id: 'avif-bmp-other', kind: 'topic', title: 'Other' }
    ], { persist: true });
    window.__folioleWorkspaceDebug?.openNode?.('remote-only-avif-bmp');
  }, { avifUrl: AVIF_URL, bmpUrl: BMP_URL });

  await expect.poll(() => desktopWindow.locator('img[alt="AvifRemote"]').evaluate(
    (img: HTMLImageElement) => img.complete && img.naturalWidth === 64 && img.naturalHeight === 64
      && img.src.startsWith('foliole-remote-image://')
  )).toBe(true);
  await expect.poll(() => desktopWindow.locator('img[alt="BmpRemote"]').evaluate(
    (img: HTMLImageElement) => img.complete && img.naturalWidth === 8 && img.naturalHeight === 6
      && img.src.startsWith('foliole-remote-image://')
  )).toBe(true);

  await desktopWindow.evaluate(() => {
    window.localStorage.setItem('foliole-auto-localize-remote-images', 'true');
    window.__folioleWorkspaceDebug?.openNode?.('localize-avif-bmp');
  });

  await expect.poll(() => desktopWindow.evaluate(
    () => window.__folioleWorkspaceDebug?.getNode?.('localize-avif-bmp')?.content ?? ''
  )).toMatch(/asset:\/\/[a-f0-9]{64}\.avif[\s\S]*asset:\/\/[a-f0-9]{64}\.bmp/);

  await installRemoteFixtureTransport(desktopApp, true);
  await desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.openNode?.('avif-bmp-other'));
  await expect.poll(() => desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId?.()))
    .toBe('avif-bmp-other');
  await desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.openNode?.('localize-avif-bmp'));

  await expect.poll(() => desktopWindow.locator('img[alt="AvifLocal"]').evaluate(
    (img: HTMLImageElement) => img.complete && img.naturalWidth === 64 && img.naturalHeight === 64
      && img.src.startsWith('foliole-asset://attachment/') && img.src.endsWith('.avif')
  )).toBe(true);
  await expect.poll(() => desktopWindow.locator('img[alt="BmpLocal"]').evaluate(
    (img: HTMLImageElement) => img.complete && img.naturalWidth === 8 && img.naturalHeight === 6
      && img.src.startsWith('foliole-asset://attachment/') && img.src.endsWith('.bmp')
  )).toBe(true);
});
