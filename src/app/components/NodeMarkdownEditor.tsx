import { useCallback } from 'react';

import { MarkdownEditor } from '../../features/editor/components/MarkdownEditor';
import type { MarkdownEditorProps } from '../../features/editor/components/markdownEditorTypes';
import { commitNodeFrontmatter } from '../../store/workspaceNodeFrontmatterCommit';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useMoveLeadingYamlOnLeave } from '../hooks/useMoveLeadingYamlOnLeave';

/** The body editor of a node, with the node's YAML field shown as its properties area. */
export function NodeMarkdownEditor(props: MarkdownEditorProps) {
  const { nodeId, onChange } = props;
  const frontmatter = useWorkspaceStore((state) => {
    const node = nodeId ? state.nodesById[nodeId] : undefined;
    return node ? node.frontmatter ?? null : undefined;
  });
  const commit = useCallback((next: string | null) => {
    if (nodeId) void commitNodeFrontmatter(nodeId, { frontmatter: next });
  }, [nodeId]);
  const noteEdit = useMoveLeadingYamlOnLeave(nodeId);
  const change = useCallback<MarkdownEditorProps['onChange']>((content, meta) => {
    if (meta?.origin !== 'history') noteEdit(meta?.nodeId ?? null);
    onChange(content, meta);
  }, [noteEdit, onChange]);

  return (
    <MarkdownEditor
      {...props}
      {...(frontmatter === undefined ? {} : { nodeFrontmatter: { value: frontmatter, onChange: commit } })}
      onChange={change}
    />
  );
}
