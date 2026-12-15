import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { runMacosA5SyncGroupMaintenance } from '../sync-group/a5-sync-group-action.mjs';

import { ACCEPTANCE_APP_ID } from './macos-a5-acceptance-package-cleanup.mjs';
import { assertImageContentFact, readAndroidImageFact, readMacImageFact } from './macos-a5-image-content-evidence.mjs';
import {
  ANDROID_MARKER, IMAGE_NAME, INITIAL_BODY, TEXT_ONLY, assertLoadedImages, connectImageWebView,
  editAndroidBody, imageDevice, openAndroidImageTopic, pasteMacImage, showAndroidImageNavigation
} from './macos-a5-image-content-ui.mjs';
import { runOversizeImportStage } from './macos-a5-oversize-import-stage.mjs';
import { readSearchPagingFixture, runSearchPagingStage } from './macos-a5-search-paging-stage.mjs';
import { runSyncTimingScenario } from './macos-a5-sync-timing-scenario.mjs';
import { observeAndAccept } from './macos-a5-single-principal-join.mjs';

async function joinImageGroup({ args, env, evidenceRoot, mechanics, session }) {
  const overview = await session.enable();
  const result = await mechanics({ appId: ACCEPTANCE_APP_ID, buildIdentity: args.buildIdentity(), env,
    evidenceRoot: path.join(evidenceRoot, 'join'), execute: args.execute, paths: args.paths, serial: args.serial,
    expectedGroupId: overview.sync_group.group_id, expectedGroupTag: overview.sync_group.group_tag,
    instrumentationArgs: ['-e', 'joinOnly', 'true'], instrumentationOwnsActivity: true,
    observeConcurrently: true, observeWhileTransportOpen: options => observeAndAccept(session, options),
    restartApp: true, testClass: 'com.foliole.android.FolioleCompanionSyncGroupJoinTest',
    validateInstrumentation: ({ stdout }) => {
      assert.match(stdout, /"joined":true/u); assert.match(stdout, /"restarted":true/u);
    } });
  await runMacosA5SyncGroupMaintenance({ action: 'activate-participation', appId: ACCEPTANCE_APP_ID,
    buildIdentity: args.buildIdentity(), env, evidenceRoot: path.join(evidenceRoot, 'automatic-enabled'),
    execute: args.execute, installMain: false, paths: args.paths, serial: args.serial });
  return result.observation.groupId;
}

async function createImageTopic(session, nodeId) {
  const workspace = await session.invoke('load_workspace_list_snapshot', { includePdfOpenings: false });
  const now = new Date().toISOString();
  const title = `T363 image ${nodeId.slice(-8)}`;
  const result = await session.invoke('create_topic', { activeNodeId: nodeId, anchorLink: null,
    content: INITIAL_BODY, createdAt: now, updatedAt: now, isTitleManual: true, kind: 'topic',
    nodeId, nodeOrder: [...workspace.nodeOrder, nodeId], parentNodeId: 'special-inbox',
    position: workspace.nodeOrder.length, reveal: null, title });
  assert.ok(result.createdNodeIds.includes(nodeId));
  return title;
}

function startAndroid(args) {
  args.checked(args.paths.adb, ['-s', args.serial, 'shell', 'am', 'start', '-W', '-n',
    `${ACCEPTANCE_APP_ID}/com.foliole.android.MainActivity`]);
}

async function requestAndroidImageSync(page, evidenceRoot, args) {
  try {
    await showAndroidImageNavigation(page, args);
    await page.getByTestId('companion-tab-settings').click();
    await page.getByTestId('companion-settings-sync').click();
    await page.getByTestId('companion-sync-now').click();
  } catch (error) {
    await page.screenshot({ path: path.join(evidenceRoot, 'android-navigation-failure.png') });
    fs.writeFileSync(path.join(evidenceRoot, 'android-navigation-failure.txt'),
      `${page.url()}\n${await page.locator('body').innerText()}`);
    throw error;
  }
}

async function openImageTopicWithEvidence(page, title, nodeId, args, evidenceRoot, afterRestart = false) {
  try { await openAndroidImageTopic(page, title, nodeId, afterRestart ? args : undefined); }
  catch (error) {
    await page.screenshot({ path: path.join(evidenceRoot, 'android-navigation-failure.png') });
    fs.writeFileSync(path.join(evidenceRoot, 'android-navigation-failure.txt'),
      `${page.url()}\n${await page.locator('body').innerText()}`);
    throw error;
  }
}

async function runImageRoundTrip({ args, device, evidenceRoot, receipt, restartMacos, session }) {
  const { nodeId } = receipt;
  receipt.stage = 'mac-insert';
  const title = await createImageTopic(session, nodeId);
  const before = await readMacImageFact(evidenceRoot, nodeId);
  const saved = await pasteMacImage(session, args, nodeId);
  const mac = await readMacImageFact(evidenceRoot, nodeId);
  if (!TEXT_ONLY) assertImageContentFact(mac, saved.content, IMAGE_NAME);
  if (!TEXT_ONLY) assert.equal(mac.versions, before.versions + 1);
  let binding = await connectImageWebView(args, device);
  // Keep the phone WebView console so a stalled sync leaves its own rejection reasons as evidence.
  binding.page.on('console', message => fs.appendFileSync(
    path.join(evidenceRoot, 'android-console.log'), `${message.type()} ${message.text()}\n`));
  receipt.stage = 'android-receive';
  receipt.firstWebView = { pid: binding.pid, socket: binding.socket };
  await requestAndroidImageSync(binding.page, evidenceRoot, args);
  await openImageTopicWithEvidence(binding.page, title, nodeId, args, evidenceRoot);
  if (!TEXT_ONLY) await assertLoadedImages(binding.page, '[data-companion-readable-document] img');
  await binding.page.screenshot({ path: path.join(evidenceRoot, 'android-received-image.png') });
  const waiting = session.waitForState({ command: 'load_node_document', commandArgs: { nodeId },
    condition: { kind: 'node-content-includes', nodeId, fragments: [ANDROID_MARKER] },
    eventName: 'onWorkspaceSyncApplied' });
  receipt.stage = 'android-edit';
  await editAndroidBody(binding.page, saved.content);
  let returned;
  try { returned = await waiting; }
  catch (error) {
    // Leave the phone-side row behind so a stalled push can be compared with the desktop row.
    fs.writeFileSync(path.join(evidenceRoot, 'android-stalled-fact.json'),
      `${JSON.stringify(await readAndroidImageFact(args, nodeId).catch(failure => ({ failure: String(failure) })), null, 2)}\n`);
    const desktop = {};
    for (const command of ['load_sync_group_overview', 'load_sync_node_conflicts', 'load_sync_peers']) {
      desktop[command] = await session.invoke(command, {}).catch(failure => ({ failure: String(failure) }));
    }
    fs.writeFileSync(path.join(evidenceRoot, 'macos-stalled-sync.json'), `${JSON.stringify(desktop, null, 2)}\n`);
    throw error;
  }
  assert.equal(returned.content, `${saved.content}\n\n${ANDROID_MARKER}`);
  const android = await readAndroidImageFact(args, nodeId);
  if (!TEXT_ONLY) assertImageContentFact(android, returned.content, IMAGE_NAME);
  startAndroid(args);
  receipt.stage = 'android-restart';
  binding = await connectImageWebView(args, device);
  receipt.restartedWebView = { pid: binding.pid, socket: binding.socket };
  assert.notEqual(receipt.restartedWebView.pid, receipt.firstWebView.pid);
  await openImageTopicWithEvidence(binding.page, title, nodeId, args, evidenceRoot, true);
  await binding.page.getByText(ANDROID_MARKER, { exact: true }).waitFor();
  if (!TEXT_ONLY) await assertLoadedImages(binding.page, '[data-companion-readable-document] img');
  await binding.page.screenshot({ path: path.join(evidenceRoot, 'android-restarted-image.png') });
  session = await restartMacos(receipt.groupId);
  receipt.stage = 'mac-restart';
  const restarted = await session.invoke('load_node_document', { nodeId });
  assert.equal(restarted.content, returned.content);
  const finalMac = await readMacImageFact(evidenceRoot, nodeId);
  if (!TEXT_ONLY) assertImageContentFact(finalMac, returned.content, IMAGE_NAME);
  await session.page.locator(`[role="treeitem"][data-node-id="${nodeId}"]`).click();
  if (!TEXT_ONLY) await assertLoadedImages(session.page, '.prompt-editor-host img.cm-md-image-element');
  await session.page.screenshot({ path: path.join(evidenceRoot, 'macos-restarted-image.png') });
  const finalAndroid = await readAndroidImageFact(args, nodeId);
  if (!TEXT_ONLY) assertImageContentFact(finalAndroid, returned.content, IMAGE_NAME);
  startAndroid(args);
  receipt.facts = { macInserted: mac, androidSaved: android, macRestarted: finalMac, androidRestarted: finalAndroid };
  return session;
}

export async function runImageContentScenario(context) {
  const { args, evidenceRoot } = context;
  const receipt = { nodeId: `t363-image-${args.buildIdentity()}`, status: 'joining' };
  const save = () => fs.writeFileSync(path.join(evidenceRoot, 'result.json'), `${JSON.stringify(receipt, null, 2)}\n`);
  let connection;
  try {
    save();
    receipt.groupId = await joinImageGroup(context);
    receipt.status = 'editing'; save();
    connection = await imageDevice(args.serial);
    const session = await runImageRoundTrip({ ...context, device: connection.device, receipt });
    receipt.stage = 'sync-timing'; save();
    const { page: timingPage } = await runSyncTimingScenario({ ...context, session, device: connection.device });
    // C560 oversize import runs only while its fixtures exist under the task artifacts.
    const fixtureRoot = path.join(args.paths.sourceRepoRoot ?? '.', '.tmp/artifacts/T902-1/fixtures');
    if (fs.existsSync(path.join(fixtureRoot, 'c560-oversize.md'))) {
      receipt.stage = 'oversize-import'; save();
      await runOversizeImportStage({ ...context, device: connection.device, page: timingPage, fixtures: {
        markdown: path.join(fixtureRoot, 'c560-oversize.md'), epub: path.join(fixtureRoot, 'c560-oversize.epub') },
      requestSync: page => requestAndroidImageSync(page, evidenceRoot, args) });
    }
    // C560 search paging runs only while its fixture exists under the task artifacts.
    const pagingFixture = path.join(args.paths.sourceRepoRoot ?? '.', '.tmp/artifacts/T858-25/fixtures/search-paging.json');
    if (fs.existsSync(pagingFixture)) {
      receipt.stage = 'search-paging'; save();
      await runSearchPagingStage({ ...context, session, page: timingPage, fixture: readSearchPagingFixture(pagingFixture),
        requestSync: page => requestAndroidImageSync(page, evidenceRoot, args) });
    }
    receipt.status = 'passed';
  } catch (error) {
    receipt.status = 'failed'; receipt.error = error.message;
    await context.session.page.screenshot({ path: path.join(evidenceRoot, 'macos-failure.png') }).catch(() => undefined);
    throw error;
  } finally { try { await connection?.close(); } finally { save(); } }
}
