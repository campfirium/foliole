import { youtubeWatchUrl } from './youtubeLink.js';

/** One caption line and when it is spoken. */
export interface YoutubeCaption { seconds: number; text: string }

export interface YoutubeChapter {
  captions: YoutubeCaption[];
  /** Null for a video without chapters. */
  title: string | null;
}

export interface YoutubeVideo {
  channel: string;
  /** Empty without a transcript that could be read. */
  chapters: YoutubeChapter[];
  description: string;
  id: string;
  title: string;
}

/** A paragraph ends at the first finished sentence past this many characters of Latin text, or at twice that without one. */
const PARAGRAPH_CHARS = 400;
/** Chinese and Japanese say as much in about half the characters. */
const DENSE_PARAGRAPH_CHARS = 200;
const DENSE_TEXT = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
/** Written without spaces between words, so lines join without one. Punctuation of these scripts counts too. */
const UNSPACED = '\\u3000-\\u30ff\\u3400-\\u9fff\\uf900-\\ufaff\\uff00-\\uffef';
const UNSPACED_END = new RegExp(`[${UNSPACED}]$`);
const UNSPACED_START = new RegExp(`^[${UNSPACED}]`);
const SENTENCE_END = /[.!?…。！？।](?:["'”’」』)\]]*)$/;
/** Captions mark a change of speaker this way. */
const SPEAKER_CHANGE = /^>>/;

function escapeHtml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
}

function clock(seconds: number) {
  const total = Math.floor(seconds);
  const [hours, minutes, rest] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, String(total % 60).padStart(2, '0')];
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

function joinLines(before: string, next: string) {
  if (!before) return next;
  return UNSPACED_END.test(before) && UNSPACED_START.test(next) ? `${before}${next}` : `${before} ${next}`;
}

/** Joins caption lines, which break in the middle of sentences, into paragraphs that keep the time of their first line. */
export function groupYoutubeCaptions(captions: YoutubeCaption[]): YoutubeCaption[] {
  const paragraphs: YoutubeCaption[] = [];
  let open: YoutubeCaption | null = null;
  for (const { seconds, text } of captions) {
    if (open && SPEAKER_CHANGE.test(text)) open = null;
    if (open) open.text = joinLines(open.text, text);
    else {
      open = { seconds, text };
      paragraphs.push(open);
    }
    const limit = DENSE_TEXT.test(open.text) ? DENSE_PARAGRAPH_CHARS : PARAGRAPH_CHARS;
    if (open.text.length >= limit * 2 || (open.text.length >= limit && SENTENCE_END.test(open.text))) open = null;
  }
  return paragraphs;
}

function descriptionHtml(description: string) {
  return description.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean)
    .map((block) => `<p>${block.split('\n').map(escapeHtml).join('<br>')}</p>`);
}

/**
 * The article a video is kept as: where it came from, then its transcript with a link to the moment each paragraph
 * starts, under the video's own chapters. Without a transcript, what its author wrote about it.
 */
export function youtubeVideoHtml({ channel, chapters, description, id }: Omit<YoutubeVideo, 'title'>) {
  const watch = youtubeWatchUrl(id);
  const parts = [`<p>${channel ? `${escapeHtml(channel)} · ` : ''}<a href="${watch}">${watch}</a></p>`];
  if (chapters.length === 0) return [...parts, ...descriptionHtml(description)].join('\n');
  for (const { captions, title } of chapters) {
    if (title) parts.push(`<h2>${escapeHtml(title)}</h2>`);
    for (const { seconds, text } of groupYoutubeCaptions(captions)) {
      parts.push(`<p><a href="${escapeHtml(youtubeWatchUrl(id, seconds))}">${clock(seconds)}</a> ${escapeHtml(text)}</p>`);
    }
  }
  return parts.join('\n');
}
