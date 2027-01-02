import { useEffect, useRef } from 'react';

import type { ChangelogRelease } from '../../../../lib/platform/nativeChangelogContract';
import { useAppearanceSettings } from '../../../features/settings/context/AppearanceSettingsProvider';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { READER_END_CUSHION_PADDING } from '../documentPanelSectionModel';
import { setActiveFeedReaderAdapter } from '../feed/feedViewStore';
import { LazyLinkPanelStack } from '../LazyLinkPanelStack';
import { MarkdownEditorWithContextMenu } from '../MarkdownEditorWithContextMenu';
import { useExternalLinkPanels } from '../useExternalLinkPanels';

import { formatWhatsNewMarkdown } from './whatsNewStore';

export function WhatsNewReader({ release }: { release: ChangelogRelease }) {
  const { locale } = useLocalization();
  const { editorAppearanceKey } = useAppearanceSettings();
  const { handleCloseExternalLink, handleLinkPanelStateChange, handleOpenExternalLink, linkPanels } = useExternalLinkPanels();
  const contentAreaRef = useRef<HTMLDivElement>(null);
  useEffect(() => () => setActiveFeedReaderAdapter(null), []);
  return (
    <div className="h-full min-h-0 pt-8 [container-type:inline-size]" ref={contentAreaRef}>
      <MarkdownEditorWithContextMenu
        article
        className="h-full"
        contentPaddingBottom={READER_END_CUSHION_PADDING}
        key={`${editorAppearanceKey}-${release.version}-${release.content.length}`}
        menuTitle={`Foliole ${release.version}`}
        nodeId={null}
        onChange={() => undefined}
        onOpenExternalLink={handleOpenExternalLink}
        onReady={setActiveFeedReaderAdapter}
        readOnly
        value={formatWhatsNewMarkdown(release, locale)}
      />
      <LazyLinkPanelStack
        anchorRootRef={contentAreaRef}
        onClose={handleCloseExternalLink}
        onStateChange={handleLinkPanelStateChange}
        panels={linkPanels}
      />
    </div>
  );
}
