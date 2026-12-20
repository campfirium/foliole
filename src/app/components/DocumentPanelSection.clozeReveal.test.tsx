import { screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';

import '../../test/reactPdfMock';

import { getImageClozeEditorPresentation } from '../../features/image-cloze/model/imageClozePresentation';

import type { DocumentPanelBody } from './DocumentPanelBody';
import { baseNode, renderSectionWithProps } from './DocumentPanelSection.imageClozeTestSupport';

const hash = 'a'.repeat(64);
vi.mock('../../features/settings/context/AppearanceSettingsProvider', () => ({
  useAppearanceSettings: () => ({ editorDisplayMode: 'preview' as const, toggleEditorDisplayMode: vi.fn() })
}));
vi.mock('./DocumentPanelBody', () => ({
  DocumentPanelBody: (props: ComponentProps<typeof DocumentPanelBody>) => <div data-testid="body"
    data-answer-pane={String(props.hasAnswerSection)} data-fit-images={String(props.fitBlockImagesToViewport)} />
}));
vi.mock('./ReadwiseBookActionsPanel', () => ({ ReadwiseBookActionsPanel: () => null }));
vi.mock('./useNodeSourceUpdatePreview', () => ({ useNodeSourceUpdatePreview: () => ({ isLoading: false, value: null }) }));

const image = `![Cover](asset://${hash}.png)`;

function renderCard(args: { reveal: string; reviewing: boolean; showAnswer: boolean }) {
  renderSectionWithProps({
    canRevealAnswerInPlace: args.reviewing,
    showAnswerSection: args.showAnswer,
    nodesById: { 'node-1': { ...baseNode, kind: 'item', content: image, reveal: args.reveal,
      anchorLink: { id: 'cloze-1', kind: 'cloze', locator: { attachmentId: hash, height: 0.2, width: 0.3, x: 0.1, y: 0.2 } } } }
  });
  const { answerPane, fitImages } = screen.getByTestId('body').dataset;
  return { answerPane, fitImages, hidden: getImageClozeEditorPresentation('node-1')?.hiddenRegionIds };
}

it('keeps the mask closed before the answer is shown', () => {
  expect(renderCard({ reveal: image, reviewing: true, showAnswer: false }))
    .toEqual({ answerPane: 'false', fitImages: 'false', hidden: ['cloze-1'] });
});

it('opens the question image at its own size without an answer pane', () => {
  expect(renderCard({ reveal: image, reviewing: true, showAnswer: true }))
    .toEqual({ answerPane: 'false', fitImages: 'false', hidden: [] });
});

it.each([
  ['an edited answer in review', { reveal: `${image}\n\nParis`, reviewing: true }],
  ['any answer outside review', { reveal: image, reviewing: false }]
])('keeps the answer pane for %s', (_name, card) => {
  expect(renderCard({ ...card, showAnswer: true })).toMatchObject({ answerPane: 'true', hidden: ['cloze-1'] });
});
