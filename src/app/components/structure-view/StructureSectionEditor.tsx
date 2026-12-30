import { Check } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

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

/** Where opening text gets a title. Enter goes on to the text. */
function StructureNewTitle({ field, onLeave }: { field: RefObject<HTMLTextAreaElement | null>; onLeave: () => void }) {
  const t = useTranslation();
  const press = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onLeave();
  };
  return (
    <textarea
      aria-label={t('desktop.structureView.editTitle')}
      className="structure-editor-title app-focus-caret"
      onKeyDown={press}
      placeholder={t('desktop.structureView.titlePlaceholder')}
      ref={field}
      rows={1}
      spellCheck={false}
    />
  );
}

/** Edits one section over its card, so nothing else on the board moves while typing. */
export function StructureSectionEditor({ connection, id, inTitle = false, isIntro, width }: {
  connection: EditorAdapterConnection; id: string; inTitle?: boolean | undefined; isIntro: boolean; width: number;
}) {
  const t = useTranslation();
  const surface = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const newTitle = useRef<HTMLTextAreaElement>(null);
  const editor = useRef<SectionTextEditor | null>(null);
  const [draft] = useState(() => readStructureDraft(connection, id, isIntro));
  const isFullText = useStructureViewStore(state => state.lines === STRUCTURE_LINES_ALL);
  const hasTitleLine = useStructureViewStore(state => isIntro && state.lines !== 0);
  const label = t('desktop.structureView.editSection');
  const readTitle = () => {
    const title = newTitle.current?.value.replace(/\s+/g, ' ').trim();
    return title && draft ? draft.titlePrefix + title : '';
  };
  const read = () => editor.current ? [readTitle(), editor.current.getText()].filter(Boolean).join('\n\n') : null;
  const finish = useStructureDraft(surface, {
    isComposing: () => editor.current?.isComposing() ?? false,
    save: () => {
      const text = editor.current?.getText();
      const title = readTitle();
      if (!draft || text === undefined || (text === draft.text && !title)) return true;
      return writeStructureDraft(connection, id, { heading: draft.heading, text, title });
    }
  });

  useLayoutEffect(() => {
    if (!host.current || !draft) return undefined;
    const { nodeId } = useStructureViewStore.getState();
    editor.current = createSectionTextEditor(host.current, { label, nodeId, text: draft.text });
    if (inTitle) newTitle.current?.focus({ preventScroll: true });
    return () => {
      editor.current?.destroy();
      editor.current = null;
    };
  }, [draft, inTitle, label]);
  useLayoutEffect(() => {
    if (surface.current) placeStructureSectionEditor(surface.current, id);
  }, [id, width]);

  return (
    <div className="structure-editor" data-full-text={isFullText || undefined} data-note-editing="false" ref={surface}>
      {hasTitleLine ? <StructureNewTitle field={newTitle} onLeave={() => editor.current?.focus()} /> : null}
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
