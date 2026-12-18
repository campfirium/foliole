// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';

import { loadCurrentSyncNodeRecord } from '../../../../../lib/core/sync/syncNodeGraph';

import { readCompanionContentSource, releaseCompanionContentBase, retainCompanionContentBase, saveCompanionContentEdit } from './companionContentEditing';
import { editableNode, editBaseline, stableEditingHost } from './companionContentEditingStable.testSupport';
import { applyCompanionEditHistory } from './companionEditHistoryReplay';
import { ContentDraftSession } from './contentDraftSession';

const state = vi.hoisted(() => ({ owner: null as Awaited<ReturnType<typeof stableEditingHost>>['owner'] | null }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true }, registerPlugin: vi.fn(() => ({})) }));
vi.mock('../runtime/iosCompanionDatabaseBootstrap', () => ({ getIosCompanionDatabaseOwner: () => state.owner }));
const hosts: Awaited<ReturnType<typeof stableEditingHost>>[] = [];
afterEach(async () => { for (const host of hosts.splice(0)) await host.close(); state.owner = null; });

type Edit = Parameters<typeof saveCompanionContentEdit>[0];
const save = Object.assign(async (_nodeId: string, _content: string, edit?: Edit) => saveCompanionContentEdit(edit!),
  { readSource: readCompanionContentSource, retainHold: retainCompanionContentBase, releaseHold: releaseCompanionContentBase });

async function openDraft() {
  const host = await stableEditingHost('android'); hosts.push(host); state.owner = host.owner;
  await host.seed(editableNode(), 'base');
  const draft = new ContentDraftSession('topic', { content: editBaseline, versionId: 'base' }, save);
  await draft.start();
  const stored = async () => {
    const record = await host.owner.read(db => loadCurrentSyncNodeRecord(db, 'topic'));
    return { content: record!.body_text, frontmatter: record!.snapshot.frontmatter ?? null };
  };
  return { draft, stored };
}

it('moves typed YAML into the properties on leaving the editor and undoes both together', async () => {
  const { draft, stored } = await openDraft();
  const typed = `---\ntitle: x\n---\n${editBaseline}`;
  draft.change(typed);
  await draft.flush();
  expect(await stored()).toEqual({ content: typed, frontmatter: null });

  await draft.leaveEditing();
  expect(await stored()).toEqual({ content: editBaseline, frontmatter: '---\ntitle: x\n---\n' });

  await applyCompanionEditHistory('topic', 'undo');
  expect(await stored()).toEqual({ content: typed, frontmatter: null });
});

it('leaves broken YAML in the body', async () => {
  const { draft, stored } = await openDraft();
  const typed = `---\nprose between rules\n---\n${editBaseline}`;
  draft.change(typed);
  await draft.leaveEditing();
  expect(await stored()).toEqual({ content: typed, frontmatter: null });
});
