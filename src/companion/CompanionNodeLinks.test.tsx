import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';

import { CompanionArticleDocument } from './CompanionArticleDocument';
import { CompanionNodeLinkProvider } from './CompanionNodeLinks';


vi.mock('../features/editor/components/MarkdownEditor', () => ({
  MarkdownEditor: (props: { onOpenNodeLink?: (title: string) => void; onOpenExternalLink?: (request: { href: string }) => void }) => (
    <div>{['foliole://node/chapter', 'foliole://node/gone', 'https://example.com'].map(href => (
      <button key={href} onClick={() => props.onOpenExternalLink?.({ href })} type="button">{href}</button>
    ))}{['node-id:chapter', 'node-id:gone', 'By Title', 'Nowhere'].map(title => (
      <button key={title} onClick={() => props.onOpenNodeLink?.(title)} type="button">{title}</button>
    ))}</div>
  )
}));

const node = (id: string, title: string) => ({ id, title, parentNodeId: null, kind: 'topic', content: '', hasContent: true });
const snapshot = {
  nodeOrder: ['chapter', 'by-title'],
  nodesById: { chapter: node('chapter', 'Chapter'), 'by-title': node('by-title', 'By Title'), gone: node('gone', 'Gone') },
  trashedNodeIds: ['gone']
} as unknown as WorkspaceSnapshot;

function setup(editing = false) {
  const onOpenNode = vi.fn();
  render(<CompanionNodeLinkProvider isEditing={() => editing} onOpenNode={onOpenNode} snapshot={snapshot}>
    <CompanionArticleDocument content="Body" nodeId="topic-1" />
  </CompanionNodeLinkProvider>);
  return onOpenNode;
}

describe('companion body links', () => {
  it('opens the topic a node-id link and a title link point at', () => {
    const onOpenNode = setup();
    fireEvent.click(screen.getByText('node-id:chapter'));
    fireEvent.click(screen.getByText('By Title'));
    expect(onOpenNode.mock.calls).toEqual([['chapter'], ['by-title']]);
  });

  it('says so instead of opening or creating a topic when the target is deleted or not found', () => {
    const onOpenNode = setup();
    fireEvent.click(screen.getByText('node-id:gone'));
    const deleted = screen.getByRole('status').textContent;
    fireEvent.click(screen.getByText('Nowhere'));
    expect(screen.getByRole('status').textContent).not.toBe(deleted);
    expect(onOpenNode).not.toHaveBeenCalled();
  });

  it('opens a Foliole link inside the app and says so when its content is gone', () => {
    const onOpenNode = setup();
    fireEvent.click(screen.getByText('foliole://node/gone'));
    expect(screen.getByRole('status')).toHaveTextContent('The content this Foliole link points to is not in this library.');
    expect(onOpenNode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('foliole://node/chapter'));
    expect(onOpenNode).toHaveBeenCalledExactlyOnceWith('chapter');
  });

  it('leaves web addresses alone', () => {
    const onOpenNode = setup();
    fireEvent.click(screen.getByText('https://example.com'));
    expect(onOpenNode).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('leaves links alone while the body is being edited', () => {
    const onOpenNode = setup(true);
    fireEvent.click(screen.getByText('node-id:chapter'));
    fireEvent.click(screen.getByText('foliole://node/chapter'));
    expect(onOpenNode).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('does nothing outside a provider', () => {
    render(<CompanionArticleDocument content="Body" nodeId="topic-1" />);
    fireEvent.click(screen.getByText('Nowhere'));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
