import type { ElectronApplication } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

// Real 64x64 SVT-AV1 AVIF and 8x6 BMP payloads encoded with ffmpeg.
const AVIF_BASE64 =
  'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAlAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAABAAAAAQAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAtbWRhdAoLAgAABVV//Gr5gEAyFhAAugIIIEEBAAAIAJXPS36DnqdTZEA=';
const BMP_BASE64 =
  'Qk3GAAAAAAAAADYAAAAoAAAACAAAAAYAAAABABgAAAAAAJAAAAAAAAAAAAAAAAAAAAAAAAAAAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8A';

const GIF_BASE64 = 'R0lGODlhAQABAIAAAP8AAAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';
const AVIF_URL = 'https://cdn.example.test/images/screenshot@2x.avif';
const BMP_URL = 'https://cdn.example.test/images/diagram.bmp';

const GIF_URL = 'https://cdn.example.test/images/dot.gif';
const WEBP_URL = 'https://cdn.example.test/images/swatch.webp';

async function installRemoteFixtureTransport(app: ElectronApplication, offline = false, webpBase64 = '') {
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
      const other = { [input.gifUrl]: ['image/gif', input.gifBase64], [input.webpUrl]: ['image/webp', input.webpBase64] }[sourceUrl];
      if (other) {
        return new Response(Uint8Array.from(Buffer.from(other[1]!, 'base64')), { headers: { 'content-type': other[0]! }, status: 200 });
      }
      return new Response(null, { status: 404 });
    });
  }, { avifBase64: AVIF_BASE64, avifUrl: AVIF_URL, bmpBase64: BMP_BASE64, bmpUrl: BMP_URL,
    gifBase64: GIF_BASE64, gifUrl: GIF_URL, webpBase64, webpUrl: WEBP_URL, offline });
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

const clipboardImageSize = (app: ElectronApplication) => app.evaluate(async ({ clipboard, nativeImage }) => {
  const item = (await clipboard.read()).find((candidate) => candidate.types.includes('image/png'));
  if (!item) return null;
  const blob = await item.getType('image/png') as Blob;
  return nativeImage.createFromBuffer(Buffer.from(await blob.arrayBuffer())).getSize();
});

test('copies and cuts AVIF, BMP, GIF and WebP attachments as clipboard images', async (
  { desktopApp, desktopWindow }
) => {
  await expectWorkspaceShell(desktopWindow);
  const webpBase64 = await desktopWindow.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 7;
    canvas.height = 5;
    canvas.getContext('2d')?.fillRect(0, 0, 7, 5);
    return canvas.toDataURL('image/webp').split(',')[1]!;
  });
  await installRemoteFixtureTransport(desktopApp, false, webpBase64);
  await desktopWindow.evaluate(async (urls) => {
    window.localStorage.setItem('foliole-auto-localize-remote-images', 'true');
    await window.__folioleWorkspaceDebug?.seedNodes?.([{
      content: urls.map(([alt, url]) => `![${alt}](${url})`).join('\n\n'), id: 'copy-formats', kind: 'topic', title: 'Copy formats'
    }, { content: 'Other article', id: 'copy-formats-other', kind: 'topic', title: 'Other' }], { persist: true });
    window.__folioleWorkspaceDebug?.openNode?.('copy-formats');
  }, [['CopyAvif', AVIF_URL], ['CopyBmp', BMP_URL], ['CopyWebp', WEBP_URL], ['CopyGif', GIF_URL]]);
  const content = () => desktopWindow.evaluate(
    () => window.__folioleWorkspaceDebug?.getNode?.('copy-formats')?.content ?? ''
  );
  await expect.poll(content).not.toContain('https://');
  // Reopen so the editor renders the localized attachments rather than the remote previews.
  await desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.openNode?.('copy-formats-other'));
  await expect.poll(() => desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId?.()))
    .toBe('copy-formats-other');
  await desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.openNode?.('copy-formats'));

  await desktopApp.evaluate(async ({ clipboard }) => {
    const root = globalThis as typeof globalThis & { imageCopyClipboardBackup?: Record<string, Blob>[] };
    root.imageCopyClipboardBackup = await Promise.all((await clipboard.read()).map(async (item) =>
      Object.fromEntries(await Promise.all(item.types.map(async (type) => [type, await item.getType(type)])))
    ));
  });
  try {
    const cases = [
      ['CopyAvif', /^(Copy image|复制图片)$/, 64, 64], ['CopyBmp', /^(Copy image|复制图片)$/, 8, 6],
      ['CopyWebp', /^(Copy image|复制图片)$/, 7, 5], ['CopyGif', /^(Cut image|剪切图片)$/, 1, 1]
    ] as const;
    for (const [alt, action, width, height] of cases) {
      await desktopApp.evaluate(({ clipboard }) => clipboard.clear());
      const image = desktopWindow.locator(`img[alt="${alt}"]`);
      await expect.poll(() => image.evaluate((img: HTMLImageElement) =>
        img.complete && img.src.startsWith('foliole-asset://') && img.naturalWidth
      )).toBe(width);
      // The cloze overlay sits over the image and is what a real right-click lands on.
      await image.click({ button: 'right', force: true });
      await desktopWindow.getByRole('menuitem', { name: action }).click();
      await expect.poll(() => clipboardImageSize(desktopApp)).toEqual({ height, width });
    }
    await expect.poll(content).not.toContain('CopyGif');
    expect(await content()).toContain('CopyAvif');
  } finally {
    await desktopApp.evaluate(async ({ ClipboardItem, clipboard }) => {
      const root = globalThis as typeof globalThis & { imageCopyClipboardBackup?: Record<string, Blob>[] };
      const payloads = root.imageCopyClipboardBackup;
      if (payloads?.length) await clipboard.write(payloads.map((payload) => new ClipboardItem(payload)));
      else clipboard.clear();
      delete root.imageCopyClipboardBackup;
    });
  }
});
