import { act } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { DocumentSourceUpdatePanel } from './DocumentSourceUpdatePanel';
import type { PanelBodyCall } from './DocumentSourceUpdatePanel.testSupport';

const { documentPanelBodyMock } = vi.hoisted(() => ({
  documentPanelBodyMock: vi.fn((props: unknown) => {
    void props;
    return <div data-testid="document-panel-body" />;
  })
}));

vi.mock('./DocumentPanelBody', () => ({ DocumentPanelBody: documentPanelBodyMock }));
vi.mock('./SourceUpdateOverviewRuler', () => ({ SourceUpdateOverviewRuler: () => null }));

interface Controls {
  setContent: (content: string) => void;
  setOpen: (open: boolean) => void;
}

function Harness(args: { controls: Partial<Controls>; onChange: (content: string) => void }) {
  const [content, setContent] = useState('');
  const [open, setOpen] = useState(true);
  Object.assign(args.controls, { setContent, setOpen });
  return (
    <DocumentSourceUpdatePanel
      comparisonMode="manual"
      comparisonSource="manual"
      currentContent="alpha"
      currentHighlightCount={0}
      currentNodeId="node-1"
      documentMaxWidth={760}
      editorAppearanceKey="appearance-1"
      manualContent={content}
      onCurrentContentChange={() => undefined}
      onManualContentChange={(next) => {
        args.onChange(next);
        // Bound the pre-fix ping-pong so a regression fails instead of hanging.
        if (vi.mocked(args.onChange).mock.calls.length < 20) setContent(next);
      }}
      onManualSaveAsTopic={async () => undefined}
      onManualSetAsBody={async () => undefined}
      onOpenChange={setOpen}
      onSourceChange={() => undefined}
      open={open}
      sourceAvailable={false}
      updatedContent={content}
      updatedHighlightCount={0}
    />
  );
}

function renderHarness() {
  const controls: Partial<Controls> = {};
  const onChange = vi.fn<(content: string) => void>();
  renderWithLocalization(<Harness controls={controls} onChange={onChange} />);
  return { controls: controls as Controls, onChange };
}

function rightPaneProps() {
  const calls = documentPanelBodyMock.mock.calls.map((call) => call[0] as PanelBodyCall);
  return calls.filter((call) => !call.readOnly && call.onEditorChange).at(-1) as PanelBodyCall;
}

describe('DocumentSourceUpdatePanel draft restore', () => {
  afterEach(() => vi.useRealTimers());

  it('does not write stale content back when a draft is restored on open and reopen', async () => {
    const { controls, onChange } = renderHarness();

    await act(async () => controls.setContent('Saved draft'));
    expect(rightPaneProps().editorContent).toBe('Saved draft');

    await act(async () => controls.setOpen(false));
    await act(async () => controls.setContent(''));
    await act(async () => controls.setOpen(true));
    await act(async () => controls.setContent('Saved draft'));

    expect(onChange).not.toHaveBeenCalled();
    expect(rightPaneProps().editorContent).toBe('Saved draft');
  });

  it('still reports a settled local edit to the owner once', async () => {
    vi.useFakeTimers();
    const { onChange } = renderHarness();

    act(() => rightPaneProps().onEditorChange?.('Typed draft'));
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(300); });

    expect(onChange.mock.calls).toEqual([['Typed draft']]);
  });
});
