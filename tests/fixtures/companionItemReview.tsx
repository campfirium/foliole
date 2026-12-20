import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import '../../src/app/styles.css';
import '../../src/companion/companionMinimal.css';
import { CompanionBottomReviewBar } from '../../src/companion/CompanionBottomReviewBar';
import { CompanionColorModeProvider } from '../../src/companion/CompanionColorModeProvider';
import { CompanionDraftProvider } from '../../src/companion/CompanionDraftProvider';
import { ReadableArticleDocument } from '../../src/companion/CompanionReadableArticleDocument';
import { ImmersiveReadableArticle } from '../../src/companion/CompanionReadableArticleSurface';
import { useCompanionImageClozePresentation } from '../../src/companion/useCompanionImageClozePresentation';
import { MouseGestureSettingsProvider } from '../../src/features/settings/context/MouseGestureSettingsProvider';
import { LocalizationProvider } from '../../src/shared/localization/LocalizationProvider';
import type { CompanionContentSaveHandler } from '../../src/shared/platform/companion/editing/companionContentEditContract';

function EditingReview({ content, answer }: { content: string; answer: string }) {
  const [editing, setEditing] = useState(false);
  const [save] = useState<CompanionContentSaveHandler>(() => Object.assign(
    async (_id: string, next: string) => ({ content: next, reveal: answer, currentVersionId: 'base', submittedVersionId: 'base' }),
    { readSource: async () => ({ content, reveal: answer, versionId: 'base' }) }
  ));
  return <><button onClick={() => setEditing(true)}>Edit item</button>
    <div style={{ height: 300, display: 'flex', flexDirection: 'column' }}>
      <ReadableArticleDocument isReviewItem allowContentEditing={editing} onSaveContent={save}
        answer={answer} scrollContainer="outer"
        readableArticle={{ nodeId: 'review-item', content, title: 'Question', hideTitleHeading: false,
          persistedNodeViewState: null, pdfAttachmentId: null, textAnchorDecorations: [] }}
        readingTypographySettings={{ contrast: 'default', fontFamily: 'sans', fontSize: 'default', lineHeight: 'default' }} />
    </div></>;
}

const wideImage = 'data:image/svg+xml;base64,' + btoa(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#457777"/></svg>'
);

const clozeHash = 'a'.repeat(64);
const clozeContent = `![Map](asset://${clozeHash}.png)`;

// The grading flow reads the mask from the card itself, so the card has to exist in the snapshot.
function createClozeSnapshot() {
  Object.assign(window, { electronAPI: { invoke: async (command: string) => command === 'resolve_attachment_resource'
    ? { status: 'ready', resource_url: wideImage, mime_type: 'image/svg+xml' } : undefined } });
  return { nodesById: { 'review-item': { id: 'review-item', kind: 'item', parentNodeId: null, title: 'Question',
    content: clozeContent, reveal: clozeContent, anchorLink: { id: 'region-1', kind: 'cloze',
      locator: { attachmentId: clozeHash, x: 0.3, y: 0.3, width: 0.3, height: 0.3 } } } }, trashedNodeIds: [] } as unknown as WorkspaceSnapshot;
}

function Review() {
  const params = new URLSearchParams(location.search);
  const long = Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1}. Content continues.`).join('\n\n');
  const cloze = params.get('question') === 'cloze';
  const [snapshot] = useState(() => cloze ? createClozeSnapshot() : null);
  const content = cloze ? clozeContent : params.get('question') === 'image' ? `![Question illustration](${wideImage})` : params.has('question') ? long : 'How do you check Flow history?';
  const answer = cloze ? clozeContent + (params.has('note') ? '\n\nMy note' : '') : params.get('answer') === 'image' ? `![Answer illustration](${wideImage})` : params.has('answer') ? long : 'Process entries, then undo and redo and verify the displayed entry.';
  const reading = params.has('reading');
  const pdfResumeTextOffset = params.has('pdfResume') ? content.indexOf('Paragraph 25.') : undefined;
  const [atEnd, setAtEnd] = useState<boolean | null>(null);
  const [revealed, setRevealed] = useState(!params.has('hidden'));
  useCompanionImageClozePresentation(snapshot, 'review-item', !cloze ? 'separate' : revealed ? 'open' : 'covered', content);
  const [grade, setGrade] = useState<number | null>(null);
  return <LocalizationProvider initialLanguagePreference="en"><CompanionColorModeProvider><MouseGestureSettingsProvider><CompanionDraftProvider>
    {params.has('editing') ? <EditingReview content={content} answer={answer} /> : <>
    <ImmersiveReadableArticle flow isReviewItem={!reading} answer={!reading && revealed ? answer : null} answerInPlace={cloze && revealed} header={<span>Flow practice</span>}
      onExit={() => {}} snapshot={snapshot}
      readableArticle={{ nodeId: 'review-item', content, title: 'Question', hideTitleHeading: false,
        persistedNodeViewState: null, pdfAttachmentId: null, textAnchorDecorations: [],
        ...(pdfResumeTextOffset === undefined ? {} : { pdfResumeTextOffset }) }}
      footer={<CompanionBottomReviewBar visible hasAnswer itemKind={reading ? 'reading' : 'fsrs'} isAnswerRevealed={revealed}
        onRevealAnswer={() => setRevealed(true)} onGrade={setGrade} onReadReviewTopic={setAtEnd}
        onPostponeReviewTopic={() => {}} onDismissReviewTopic={() => {}} reviewCardKey="review-item" />} />
    {reading ? <output aria-label="Read position">{atEnd === null ? 'None' : atEnd ? 'End' : 'Before end'}</output> : null}
    <output aria-label="Submitted grade">{grade ?? 'None'}</output>
    </>}
  </CompanionDraftProvider></MouseGestureSettingsProvider></CompanionColorModeProvider></LocalizationProvider>;
}

createRoot(document.getElementById('root')!).render(<Review />);
