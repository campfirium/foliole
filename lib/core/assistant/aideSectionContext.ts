/** Longest section Aide accepts with a question. The window checks first; the main process refuses anything longer. */
export const AIDE_SECTION_MAX_CHARS = 20_000;

export interface AideSectionContext {
  markdown: string;
  title: string;
}

/** Sent with every message while a section is referenced, so an answer always works on its latest text. */
export function formatAideSectionContext(section: AideSectionContext) {
  return [
    `The user is working on this section of the open material${section.title ? `, titled ${JSON.stringify(section.title)}` : ''}. This is its current text:`,
    '<section>',
    section.markdown,
    '</section>',
    'When asked to rewrite, polish, shorten or extend it, reply with the revised Markdown of this section only, without comments before or after it. '
      + 'The user puts the reply in place themselves, so do not edit the material with tools unless they ask you to.'
  ].join('\n');
}

/** Everything that goes in front of the user's own words in one turn. */
export function joinAideTurnContext(attachedContext: string | undefined, section: AideSectionContext | undefined) {
  return [attachedContext, section && formatAideSectionContext(section)].filter(Boolean).join('\n\n') || undefined;
}
