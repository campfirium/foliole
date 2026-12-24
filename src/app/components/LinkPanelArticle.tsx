import { EditorView } from '@codemirror/view';
import { useLayoutEffect, useRef } from 'react';

import { useAppearanceSettings } from '../../features/settings/context/AppearanceSettingsProvider';
import { applyEditorTypographyScale } from '../../features/settings/model/appearanceTypography';
import type { ExternalLinkOpenRequest } from '../../shared/platform/externalLinkOpenRequest';
import { openExternalUrl } from '../../shared/platform/runtimeExternalNavigation';
import { AppLoadingState } from '../../shared/ui';

import { useLinkPanelView } from './linkPanelView';
import { MarkdownEditorWithContextMenu } from './MarkdownEditorWithContextMenu';
import type { useLinkPanelArticle } from './useLinkPanelArticle';

/** Lies over the page, which stays loaded underneath. */
const COVER_CLASS_NAME = 'absolute inset-0 bg-canvas';
/** At 100% the text is a step smaller than in the document area, as the panel is narrower. */
const TEXT_SCALE = 0.85;

/** Sizes the text of the panel alone; the settings size the document area. */
function useTextZoom() {
  const { interfaceFontSize } = useAppearanceSettings();
  const { textZoom } = useLinkPanelView();
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    applyEditorTypographyScale(ref.current, interfaceFontSize * TEXT_SCALE * (textZoom / 100));
    const editor = ref.current.querySelector<HTMLElement>('.cm-editor');
    if (editor) EditorView.findFromDOM(editor)?.requestMeasure();
  }, [interfaceFontSize, textZoom]);
  return ref;
}

export function LinkPanelArticle(props: {
  article: ReturnType<typeof useLinkPanelArticle>;
  title: string;
  url: string;
}) {
  const { content, openLink, view } = props.article;
  if (view === 'page') return null;
  if (view === 'waiting' || content === null) {
    return (
      <div className={`${COVER_CLASS_NAME} flex items-center justify-center px-6`}>
        <AppLoadingState />
      </div>
    );
  }
  return <LinkPanelArticleText content={content} onOpenLink={openLink} title={props.title} url={props.url} />;
}

function LinkPanelArticleText(props: { content: string; onOpenLink: (href: string) => void; title: string; url: string }) {
  const { editorAppearanceKey } = useAppearanceSettings();
  const textRef = useTextZoom();
  const openLink = (request: ExternalLinkOpenRequest) => {
    if (request.target === 'browser' || !/^https?:/i.test(request.href)) void openExternalUrl(request.href);
    else props.onOpenLink(request.href);
  };
  return (
    <div className={COVER_CLASS_NAME} ref={textRef}>
      <MarkdownEditorWithContextMenu
        article
        className="h-full"
        key={`link-panel-${editorAppearanceKey}-${props.url}`}
        menuTitle={props.title}
        nodeId={null}
        onChange={() => undefined}
        onOpenExternalLink={openLink}
        readOnly
        value={props.content}
      />
    </div>
  );
}
