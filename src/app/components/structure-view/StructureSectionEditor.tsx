import { Check } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { createSectionTextEditor, type SectionTextEditor } from '../../../features/editor/adapters/sectionTextEditor';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton } from '../../../shared/ui';

import { StructureCopyButton } from './StructureCopyButton';
import { placeStructureSectionEditor } from './structureSectionEditorPlace';
import { readStructureDraft, writeStructureDraft } from './structureViewEdits';
import { STRUCTURE_LINES_ALL } from './structureViewLayout';
import { useStructureViewStore } from './structureViewStore';
import { useStructureDraft } from './useStructureDraft';

/** Edits one section over its card, so nothing else on the board moves while typing. */
export function StructureSectionEditor({ connection, id, isIntro, width }: {
  connection: EditorAdapterConnection; id: string; isIntro: boolean; width: number;
}) {
  const t = useTranslation();
  const surface = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<SectionTextEditor | null>(null);
  const [draft] = useState(() => readStructureDraft(connection, id, isIntro));
  const isFullText = useStructureViewStore(state => state.lines === STRUCTURE_LINES_ALL);
  const label = t('desktop.structureView.editSection');
  const read = () => editor.current?.getText() ?? null;
  const finish = useStructureDraft(surface, {
    isComposing: () => editor.current?.isComposing() ?? false,
    save: () => {
      const text = read();
      return !draft || text === null || text === draft.text || writeStructureDraft(connection, id, draft.heading, text);
    }
  });

  useLayoutEffect(() => {
    if (!host.current || !draft) return undefined;
    const { nodeId } = useStructureViewStore.getState();
    editor.current = createSectionTextEditor(host.current, { label, nodeId, text: draft.text });
    return () => {
      editor.current?.destroy();
      editor.current = null;
    };
  }, [draft, label]);
  useLayoutEffect(() => {
    if (surface.current) placeStructureSectionEditor(surface.current, id);
  }, [id, width]);

  return (
    <div className="structure-editor" data-full-text={isFullText || undefined} data-note-editing="false" ref={surface}>
      <div className="structure-editor-text" ref={host} />
      <div className="structure-editor-bar">
        <StructureCopyButton readText={read} />
        <AppIconButton
          className="size-7"
          icon={<Check className="size-4" />}
          label={t('desktop.structureView.done')}
          onClick={finish}
          title={t('desktop.structureView.done')}
        />
      </div>
    </div>
  );
}
