import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { requestActiveFeedSelectionAnnotation } from '../components/feed/feedSelectionAnnotation';
import { requestActivePdfSelectionAnnotation } from '../components/pdfSurfaceRegistration';
import type { WorkspaceLayoutProps } from '../components/WorkspaceLayout';

type EditorCommands = WorkspaceLayoutProps['editorCommands'];

// A Feed annotation runs after the post's Topic opens; by then the commands built at keypress
// time still point at the node that was active before, so it reads the latest ones instead.
let latestEditorCommands: EditorCommands | null = null;

export function createSelectionAnnotationPaletteActions(args: {
  layoutProps: WorkspaceLayoutProps;
  runtime: { editorRef: { current: EditorAdapter | null } };
}) {
  latestEditorCommands = args.layoutProps.editorCommands;
  const run = (kind: 'cloze' | 'highlight' | 'note', pick: (commands: EditorCommands) => () => void) => () => {
    if (requestActivePdfSelectionAnnotation(kind)) return;
    const feedTarget = {
      annotate: () => pick(latestEditorCommands ?? args.layoutProps.editorCommands)(),
      editor: () => args.runtime.editorRef.current
    };
    if (!requestActiveFeedSelectionAnnotation(feedTarget, kind)) pick(args.layoutProps.editorCommands)();
  };
  return {
    addSelectionNote: run('note', (commands) => commands.onOpenSelectionNote),
    createSelectionCloze: run('cloze', (commands) => commands.onCreateCloze),
    createSelectionHighlight: run('highlight', (commands) => commands.onCreateHighlight)
  };
}
