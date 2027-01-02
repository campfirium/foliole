import { countFeedWords, feedHtmlToPlainText } from '../feed/sanitizeFeedHtml.js';

import { youtubeWatchUrl } from './youtubeLink.js';
import { youtubeVideoHtml, type YoutubeChapter } from './youtubeTranscriptArticle.js';

export interface YoutubeRequests {
  /** The title the browser shows, kept with the link when YouTube does not answer. */
  knownTitle?: string | undefined;
  /** Sends JSON to YouTube and reads its JSON answer; null when nothing usable came back. */
  post: (url: string, body: object) => Promise<unknown>;
  /** Leaves out the description, cover and figures around the transcript. */
  transcriptOnly?: boolean | undefined;
}

export interface YoutubeVideoArticle {
  finalUrl: string;
  html: string;
  kind: 'article';
  title: string;
  titleInHtml: false;
  /** The video has no transcript, or none could be read; the article holds only its description. */
  transcriptMissing?: true;
  wordCount: number;
}

export type YoutubeVideoRead =
  | { kind: 'article'; article: YoutubeVideoArticle }
  | { kind: 'failed'; reason: 'blocked' | 'no_article' | 'unreachable' };

interface CaptionTrack { kind?: string; languageCode?: string }
interface PlayerResponse {
  captions?: { playerCaptionsTracklistRenderer?: {
    audioTracks?: { audioTrackId?: string; defaultCaptionTrackIndex?: number }[]; captionTracks?: CaptionTrack[];
  } };
  microformat?: { playerMicroformatRenderer?: { publishDate?: string } };
  playabilityStatus?: { status?: string };
  videoDetails?: {
    author?: string; shortDescription?: string; thumbnail?: { thumbnails?: { url?: string; width?: number }[] };
    title?: string; viewCount?: string;
  };
}

const API = 'https://www.youtube.com/youtubei/v1';
const CLIENT = { clientName: 'WEB', clientVersion: '2.20261222.00.00' };
const DAY_MS = 24 * 60 * 60_000;

/** YouTube answers only a player that seems recent, which it tells by the day it was built, counted from 1970. */
function playerBuildDay() {
  return Math.floor(Date.now() / DAY_MS) - 14;
}

/**
 * The language spoken in the video. YouTube otherwise answers in the reader's language, with a translation. A dubbed
 * video marks its original sound with `.4`; automatic captions exist only for the spoken language.
 */
function spokenLanguage(player: PlayerResponse | null) {
  const { audioTracks = [], captionTracks = [] } = player?.captions?.playerCaptionsTracklistRenderer ?? {};
  const original = audioTracks.find(({ audioTrackId }) => audioTrackId?.endsWith('.4'))?.audioTrackId?.slice(0, -2);
  const usual = captionTracks[audioTracks[0]?.defaultCaptionTrackIndex ?? 0];
  return original || captionTracks.find(({ kind }) => kind === 'asr')?.languageCode || usual?.languageCode || 'en';
}

/** The largest cover YouTube lists. For a video nobody can play any more, such as an ended broadcast, it lists ones that are gone. */
function coverOf(player: PlayerResponse | null) {
  if (player?.playabilityStatus?.status === 'UNPLAYABLE') return null;
  const covers = (player?.videoDetails?.thumbnail?.thumbnails ?? []).filter(({ url }) => url);
  return covers.sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url ?? null;
}

/** The transcript panel's request names its video in a protobuf message: field 149 holding the ID and a 1. */
function transcriptParams(videoId: string) {
  return btoa(`\xaa\x09\x0f\x0a\x0b${videoId}\x18\x01`);
}

type Json = Record<string, unknown>;
function childOf(value: unknown, ...keys: string[]): unknown {
  return keys.reduce<unknown>((current, key) => (current as Json | null | undefined)?.[key], value);
}
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Without the copies some captions hold of their lines, drawn on top of each other with invisible characters between. */
function cleanCaption(text: string) {
  const lines: string[] = [];
  for (const piece of text.split('\u200b')) {
    const line = piece.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    lines.push(line);
    for (let size = Math.floor(lines.length / 2); size > 0; size -= 1) {
      const copy = lines.slice(-size);
      if (copy.every((value, index) => value === lines[lines.length - size * 2 + index])) {
        lines.length -= size;
        break;
      }
    }
  }
  return lines.join(' ');
}

function readCaption(row: unknown) {
  const item = childOf(row, 'macroMarkersPanelItemViewModel');
  const text = listOf(childOf(item, 'item', 'timelineItemViewModel', 'contentItems'))
    .map((content) => childOf(content, 'transcriptSegmentViewModel', 'simpleText')).filter((part) => typeof part === 'string').join(' ');
  const seconds = Number(childOf(item, 'onTap', 'innertubeCommand', 'watchEndpoint', 'startTimeSeconds') ?? 0);
  return { seconds: Number.isFinite(seconds) ? seconds : 0, text: cleanCaption(text) };
}

/** Without the "Chapter 2: " YouTube puts before the title the author gave. */
function chapterTitle(section: unknown, number: number) {
  const title = childOf(section, 'header', 'macroMarkersPanelItemViewModel', 'item', 'timelineChapterViewModel', 'title');
  if (typeof title !== 'string') return null;
  return title.replace(new RegExp(`^\\D{0,20}${number}\\D{0,10}?[:：]\\s*`), '').trim() || null;
}

export function readYoutubeTranscript(response: unknown): YoutubeChapter[] {
  const sections = listOf(childOf(response, 'content', 'engagementPanelSectionListRenderer', 'content', 'sectionListRenderer', 'contents'));
  return sections.map((entry, index) => {
    const section = childOf(entry, 'itemSectionRenderer');
    const captions = listOf(childOf(section, 'contents')).map(readCaption).filter(({ text }) => text);
    return { captions, title: chapterTitle(section, index + 1) };
  }).filter(({ captions }) => captions.length > 0);
}

/** Reads a video as an article: its transcript in the language it is spoken in, or without one, only what is known about it. */
export async function readYoutubeVideo(videoId: string, { knownTitle, post, transcriptOnly }: YoutubeRequests): Promise<YoutubeVideoRead> {
  const ask = (path: string, hl: string, body: object) =>
    post(`${API}/${path}?prettyPrint=false`, { context: { client: { ...CLIENT, hl } }, ...body });
  const player = await ask('player', 'en', {
    playbackContext: { contentPlaybackContext: { signatureTimestamp: playerBuildDay() } }, videoId
  }) as PlayerResponse | null;
  const { author: channel = '', shortDescription: description = '', title = knownTitle } = player?.videoDetails ?? {};
  if (!title) {
    const refused = player?.playabilityStatus?.status === 'LOGIN_REQUIRED';
    return { kind: 'failed', reason: refused ? 'blocked' : player ? 'no_article' : 'unreachable' };
  }
  // Only a video YouTube agrees to play tells whether it has captions; for any other the transcript is asked for anyway.
  const hasNone = player?.playabilityStatus?.status === 'OK' && !player.captions?.playerCaptionsTracklistRenderer?.captionTracks?.length;
  const chapters = hasNone ? [] : readYoutubeTranscript(await ask('get_panel', spokenLanguage(player), {
    panelId: 'PAmodern_transcript_view', params: transcriptParams(videoId)
  }));
  const finalUrl = youtubeWatchUrl(videoId);
  const views = /^\d+$/.test(player?.videoDetails?.viewCount ?? '') ? Number(player?.videoDetails?.viewCount) : null;
  const published = /^\d{4}-\d{2}-\d{2}/.exec(player?.microformat?.playerMicroformatRenderer?.publishDate ?? '')?.[0] ?? null;
  const about = transcriptOnly
    ? { description: '', published: null, thumbnail: null, views: null }
    : { description, published, thumbnail: coverOf(player), views };
  const html = youtubeVideoHtml({ ...about, channel, chapters, id: videoId });
  return {
    article: {
      finalUrl, html, kind: 'article', title, titleInHtml: false, wordCount: countFeedWords(feedHtmlToPlainText(html, finalUrl)),
      ...(chapters.length === 0 ? { transcriptMissing: true as const } : {})
    },
    kind: 'article'
  };
}
