import { expect, it, vi } from 'vitest';

import { canonicalWebLinkSource } from './webLinkLibraryMatch.js';
import { parseYoutubeVideoId } from './youtubeLink.js';
import { groupYoutubeCaptions } from './youtubeTranscriptArticle.js';
import { youtubePanelAnswer, youtubePlayerAnswer } from './youtubeTranscriptFixture.js';
import { readYoutubeVideo, type YoutubeRequests } from './youtubeVideo.js';

const ID = 'aircAruvnKk';
const LINES: { lines: [number, string][]; title?: string }[] = [{ lines: [[0, 'Hello there.'], [4.2, 'It goes on']] }];

function youtube(player: unknown, panel: unknown = youtubePanelAnswer(LINES)) {
  return vi.fn<YoutubeRequests['post']>(async (url) => (url.includes('/player?') ? player : panel));
}

async function article(post: ReturnType<typeof youtube>) {
  const read = await readYoutubeVideo(ID, { post });
  if (read.kind !== 'article') throw new Error(read.reason);
  return read.article;
}

/** The language the transcript was asked for in; null when it was not asked for. */
function askedLanguage(post: ReturnType<typeof youtube>) {
  const body = post.mock.calls.find(([url]) => url.includes('/get_panel?'))?.[1] as { context: { client: { hl: string } } } | undefined;
  return body?.context.client.hl ?? null;
}

it('knows a video by any of its addresses, and records them all as one page', () => {
  for (const url of [`https://www.youtube.com/watch?v=${ID}&list=PL1&t=30s`, `https://youtu.be/${ID}?si=abc`, `https://m.youtube.com/watch?app=desktop&v=${ID}`,
    `https://www.youtube.com/shorts/${ID}`, `https://youtube.com/live/${ID}`, `https://www.youtube-nocookie.com/embed/${ID}`]) {
    expect(parseYoutubeVideoId(url)).toBe(ID);
    expect(canonicalWebLinkSource(url)).toBe(`https://www.youtube.com/watch?v=${ID}`);
  }
  for (const url of ['https://www.youtube.com/@channel', 'https://www.youtube.com/playlist?list=PL1', 'https://www.youtube.com/watch?v=short',
    `https://youtube.com.example/watch?v=${ID}`, `https://vimeo.com/${ID}`, 'not a link']) expect(parseYoutubeVideoId(url)).toBeNull();
});

it('keeps the transcript under its chapters, each paragraph linked to its moment', async () => {
  const { html, title, transcriptMissing } = await article(youtube(youtubePlayerAnswer({ captionTracks: [{ languageCode: 'en' }] }), youtubePanelAnswer([
    { lines: [[0, 'Welcome <everyone>.']], title: 'Chapter 1: Intro' },
    { lines: [[3671.6, 'The second part.']], title: '第 2 章：2024: a year' }
  ])));
  expect(title).toBe('A Talk & Its Title');
  expect(transcriptMissing).toBeUndefined();
  expect(html.split('\n')).toEqual([
    `<p>A Channel · <a href="https://www.youtube.com/watch?v=${ID}">https://www.youtube.com/watch?v=${ID}</a></p>`,
    '<p>First line<br>second line</p>',
    '<p>More &lt;here&gt;</p>',
    '<hr>',
    '<h2>Intro</h2>',
    `<p><a href="https://www.youtube.com/watch?v=${ID}">0:00</a> Welcome &lt;everyone&gt;.</p>`,
    '<h2>2024: a year</h2>',
    `<p><a href="https://www.youtube.com/watch?v=${ID}&amp;t=3671s">1:01:11</a> The second part.</p>`
  ]);
});

it('puts the date, views, largest cover and linked description above the transcript', async () => {
  const details = {
    shortDescription: 'More: https://a.example/?b=1&c=2。然后 (https://d.example/x).', viewCount: '980505',
    thumbnail: { thumbnails: [{ url: 'https://i.ytimg.com/vi/a/big.jpg?v=1&w=2', width: 1920 }, { url: 'https://i.ytimg.com/vi/a/small.jpg', width: 168 }] }
  };
  const player = {
    ...youtubePlayerAnswer({ captionTracks: [{ languageCode: 'en' }] }, details),
    microformat: { playerMicroformatRenderer: { publishDate: '2025-10-03T08:11:25-07:00' } }
  };
  expect((await article(youtube(player))).html.split('\n').slice(1, 5)).toEqual([
    '<p>2025-10-03 · 980,505 views</p>',
    '<p><img src="https://i.ytimg.com/vi/a/big.jpg?v=1&amp;w=2" alt=""></p>',
    '<p>More: <a href="https://a.example/?b=1&amp;c=2">https://a.example/?b=1&amp;c=2</a>。然后 (<a href="https://d.example/x">https://d.example/x</a>).</p>',
    '<hr>'
  ]);
  expect((await article(youtube({ ...player, playabilityStatus: { status: 'UNPLAYABLE' } }))).html).not.toContain('<img');
});

it('asks for the language spoken in the video, not a translation or a dub', async () => {
  const cases: [object, string][] = [
    [{ audioTracks: [{ audioTrackId: 'fr.3' }, { audioTrackId: 'en-US.4' }], captionTracks: [{ languageCode: 'ar' }, { kind: 'asr', languageCode: 'en' }] }, 'en-US'],
    [{ audioTracks: [{}], captionTracks: [{ languageCode: 'en' }, { kind: 'asr', languageCode: 'es' }] }, 'es'],
    [{ audioTracks: [{ defaultCaptionTrackIndex: 1 }], captionTracks: [{ languageCode: 'en' }, { languageCode: 'zh-Hans' }] }, 'zh-Hans']
  ];
  for (const [captions, language] of cases) {
    const post = youtube(youtubePlayerAnswer(captions));
    await article(post);
    expect(askedLanguage(post)).toBe(language);
  }
});

it('keeps the description of a video without a transcript', async () => {
  const silent = youtube(youtubePlayerAnswer(null));
  const { html, transcriptMissing } = await article(silent);
  expect(transcriptMissing).toBe(true);
  expect(html).toContain('<p>First line<br>second line</p>\n<p>More &lt;here&gt;</p>');
  expect(askedLanguage(silent)).toBeNull();
  // Captions exist, but YouTube did not give them.
  for (const panel of [null, {}, youtubePanelAnswer([])]) {
    expect((await article(youtube(youtubePlayerAnswer({ captionTracks: [{ languageCode: 'en' }] }), panel))).transcriptMissing).toBe(true);
  }
});

it('says why a video gives nothing, but keeps one whose title the browser already shows', async () => {
  const none = youtube(null, null);
  await expect(readYoutubeVideo(ID, { post: none })).resolves.toEqual({ kind: 'failed', reason: 'unreachable' });
  await expect(readYoutubeVideo(ID, { post: youtube({ playabilityStatus: { status: 'ERROR' } }) })).resolves.toEqual({ kind: 'failed', reason: 'no_article' });
  await expect(readYoutubeVideo(ID, { post: youtube({ playabilityStatus: { status: 'LOGIN_REQUIRED' } }) })).resolves.toEqual({ kind: 'failed', reason: 'blocked' });
  await expect(readYoutubeVideo(ID, { knownTitle: 'Seen', post: none }))
    .resolves.toMatchObject({ article: { title: 'Seen', transcriptMissing: true }, kind: 'article' });
});

it('drops the copies some captions hold of their own lines', async () => {
  const z = '\u200b \u200b\u200b';
  const { html } = await article(youtube(youtubePlayerAnswer({ captionTracks: [{ languageCode: 'en' }] }), youtubePanelAnswer([{ lines: [
    [0, `${z}one of these${z}people wins${z}one of these${z}people wins${z}`], [2, `${z}Red light.${z}Red light.${z}(shot)${z}(shot)${z}`]
  ] }])));
  expect(html).toContain('</a> one of these people wins Red light. (shot)</p>');
});

it('joins lines into paragraphs that end with a sentence, and starts one for each speaker', () => {
  const line = `${'word '.repeat(19)}word`;
  const grouped = groupYoutubeCaptions([...Array.from({ length: 5 }, (_, index) => ({ seconds: index, text: index === 4 ? `${line}.` : line })),
    { seconds: 9, text: 'Next.' }, { seconds: 10, text: '>> Another voice.' }]);
  expect(grouped.map(({ seconds }) => seconds)).toEqual([0, 9, 10]);
  // Automatic captions have no punctuation, so length alone ends a paragraph.
  expect(groupYoutubeCaptions(Array.from({ length: 20 }, (_, seconds) => ({ seconds, text: line }))).length).toBeGreaterThan(1);
  expect(groupYoutubeCaptions([{ seconds: 0, text: '今天我们' }, { seconds: 1, text: '开始吧' }, { seconds: 2, text: 'OK' }])[0]!.text).toBe('今天我们开始吧 OK');
});
