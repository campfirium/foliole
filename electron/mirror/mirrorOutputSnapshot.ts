import path from 'node:path';

import { readNodeAuthorText } from '../../lib/core/nodes/nodeAuthorFrontmatter.js';
import { readDatabaseChangeToken } from '../database/databaseChangeToken.js';
import { loadWorkspaceNodeDocument } from '../database/workspaceNodeDocument.js';
import { loadWorkspaceSnapshot, type WorkspaceSnapshot } from '../database/workspaceSnapshot.js';
import { loadLibraryPathSettingsSync } from '../ipc/libraryPaths.js';

import { collectArticleMirrorPlans, type ArticleMirrorPlan } from './articleMirrorPlanning.js';
import { loadMirrorArticleRecords, type MirrorArticleRecord, resolveAbsoluteMirrorPath } from './mirrorOutputStorage.js';
import { collectProtectedMirrorPaths, mirrorPathKey } from './mirrorPathIdentity.js';
import { collectChangedMirrorOwners, collectChangedMirrorPaths } from './mirrorPathOwnership.js';
import { captureScopedMirrorPlans } from './mirrorScopedCapture.js';
import { loadMirrorNodesByIds } from './mirrorScopedTree.js';

export function captureMirrorOutputSnapshot(includeBody = true, articleIds?: string[]) {
  const paths = loadLibraryPathSettingsSync();
  const scoped = includeBody && Boolean(articleIds?.length);
  const scopedCapture = scoped ? captureScopedMirrorPlans(articleIds!, paths.mirror) : null;
  if (scopedCapture) {
    const selected = new Set(articleIds);
    const selectedPlans = scopedCapture.plans.filter((plan) => selected.has(plan.articleId));
    // Recaptures for this pass stay within the same scope; anything it cannot decide falls back to the library.
    return { ...scopedCapture, paths, scopeArticleIds: [...selected],
      snapshot: loadMirrorPlanBodies(scopedCapture.snapshot, selectedPlans) as WorkspaceSnapshot | null };
  }
  let snapshot = loadWorkspaceSnapshot({ includeBody: includeBody && !scoped, includeReveal: includeBody && !scoped });
  const plans = snapshot ? collectArticleMirrorPlans(snapshot, paths.mirror) : [];
  const recordsByArticleId = loadMirrorArticleRecords();
  if (scoped && snapshot) {
    const selected = new Set(articleIds);
    const changedOwners = collectChangedMirrorOwners(plans, recordsByArticleId, selected);
    const selectedPlans = plans.filter((plan) => selected.has(plan.articleId) || changedOwners.has(plan.articleId));
    snapshot = loadMirrorPlanBodies(snapshot, selectedPlans);
  }
  return { paths, plans, recordsByArticleId, scopeArticleIds: undefined as string[] | undefined, snapshot };
}

/** A metadata-only recapture covering what `captured` covered. */
function recaptureMirrorOutput(captured: { scopeArticleIds?: string[] | undefined }): CapturedMirrorOutput {
  const paths = loadLibraryPathSettingsSync();
  const scopeArticleIds = captured.scopeArticleIds;
  const scoped = scopeArticleIds ? captureScopedMirrorPlans(scopeArticleIds, paths.mirror) : null;
  if (scoped) return { ...scoped, paths, scopeArticleIds, snapshot: scoped.snapshot as WorkspaceSnapshot | null };
  const full = captureMirrorOutputSnapshot(false);
  if (!scopeArticleIds || !full.snapshot) return full;
  // Rendered revisions came from scoped node rows; compare the selected plans against rows of the same shape.
  const selected = new Set(scopeArticleIds);
  const nodeIds = full.plans.filter((plan) => selected.has(plan.articleId))
    .flatMap((plan) => [plan.articleId, ...plan.derivedNodeIds, ...plan.manualTopicIds]);
  const nodesById = { ...full.snapshot.nodesById };
  for (const { node } of loadMirrorNodesByIds(nodeIds)) nodesById[node.id] = node;
  return { ...full, scopeArticleIds, snapshot: { ...full.snapshot, nodesById } };
}

export function captureArticleMirrorSnapshot(articleId: string) {
  const captured = captureMirrorOutputSnapshot(false);
  const plan = captured.plans.find((candidate) => candidate.articleId === articleId);
  if (!plan || !captured.snapshot) return null;
  return { ...captured, plan, snapshot: loadMirrorPlanBodies(captured.snapshot, [plan]) };
}

function loadMirrorPlanBodies(snapshot: WorkspaceSnapshot, plans: ArticleMirrorPlan[]) {
  const nodesById = { ...snapshot.nodesById };
  const nodeIds = new Set(plans.flatMap((plan) => [plan.articleId, ...plan.derivedNodeIds, ...plan.manualTopicIds]));
  for (const nodeId of nodeIds) {
    const node = nodesById[nodeId];
    const document = loadWorkspaceNodeDocument(nodeId);
    if (!node || !document) throw new Error(`Mirror render node is missing: ${nodeId}`);
    nodesById[nodeId] = { ...node, content: document.content, frontmatter: document.frontmatter, reveal: document.reveal, authorText: readNodeAuthorText(document.frontmatter ?? '') };
  }
  return { ...snapshot, nodesById };
}

export function mirrorPlanRevision(
  snapshot: NonNullable<ReturnType<typeof loadWorkspaceSnapshot>>,
  plan: ArticleMirrorPlan
) {
  const nodeIds = [plan.articleId, ...plan.derivedNodeIds, ...plan.manualTopicIds];
  return JSON.stringify({
    plan,
    nodes: nodeIds.map((nodeId) => snapshot.nodesById[nodeId] ?? null)
  });
}

type CapturedMirrorOutput = ReturnType<typeof captureMirrorOutputSnapshot>;

function collectRetirementProtection(captured: CapturedMirrorOutput, articleId: string) {
  const plans = captured.plans.filter((plan) => plan.articleId !== articleId).map((plan) => plan.targetPath);
  const records = [...captured.recordsByArticleId.values()].filter((record) => record.articleId !== articleId)
    .map((record) => resolveAbsoluteMirrorPath(captured.paths.mirror, record.relativePath));
  return {
    paths: collectProtectedMirrorPaths([...plans, ...records]),
    files: new Set([...plans, ...records].map((file) => mirrorPathKey(path.resolve(file))))
  };
}

/**
 * Checks rendered mirrors against the library for one sync pass. The workspace is reloaded only
 * when the database changed since it was last verified, not once per article.
 * Every method must run while the caller owns the database connection.
 */
export function createMirrorPlanCurrency(seed: CapturedMirrorOutput) {
  let verified = {
    captured: { ...seed, recordsByArticleId: new Map(seed.recordsByArticleId) },
    token: readDatabaseChangeToken()
  };
  const expectedRecords = new Map(seed.recordsByArticleId);
  let changedOwnershipPaths = new Set<string>();
  const current = () => {
    const token = readDatabaseChangeToken();
    if (token !== verified.token || loadLibraryPathSettingsSync().mirror !== verified.captured.paths.mirror) {
      const captured = recaptureMirrorOutput(seed);
      changedOwnershipPaths = collectChangedMirrorPaths(expectedRecords, captured.recordsByArticleId);
      verified = { captured, token };
    }
    return verified.captured;
  };
  return {
    changedPlanPaths(plans: ArticleMirrorPlan[]) {
      const currentPaths = new Map(current().plans.map((plan) => [plan.articleId, plan.relativePath]));
      return plans.filter((plan) => currentPaths.get(plan.articleId) !== plan.relativePath).map((plan) => plan.articleId);
    },
    retirementProtectedPaths: (articleId: string) => collectRetirementProtection(current(), articleId),
    isArticleStillAbsent: (articleId: string) => !current().plans.some((plan) => plan.articleId === articleId),
    isPlanCurrent(articleId: string, revision: string) {
      const { plans, snapshot } = current();
      const plan = plans.find((candidate) => candidate.articleId === articleId);
      if (!plan || !snapshot) return false;
      const oldPath = expectedRecords.get(articleId)?.relativePath;
      if (changedOwnershipPaths.has(mirrorPathKey(plan.relativePath)) ||
        (oldPath && changedOwnershipPaths.has(mirrorPathKey(oldPath)))) return false;
      const nodesById: WorkspaceSnapshot['nodesById'] = {};
      for (const nodeId of [plan.articleId, ...plan.derivedNodeIds, ...plan.manualTopicIds]) {
        const node = snapshot.nodesById[nodeId];
        const document = loadWorkspaceNodeDocument(nodeId);
        if (!node || !document) return false;
        nodesById[nodeId] = { ...node, content: document.content, frontmatter: document.frontmatter, reveal: document.reveal, authorText: readNodeAuthorText(document.frontmatter ?? '') };
      }
      return mirrorPlanRevision({ ...snapshot, nodesById }, plan) === revision;
    },
    /** Runs this pass's own write; it does not count as a library change unless another one preceded it. */
    async ownWrite<T>(
      write: () => Promise<T> | T,
      updateRecords: (records: Map<string, MirrorArticleRecord>) => void
    ) {
      const before = readDatabaseChangeToken();
      const result = await write();
      if (before === verified.token) {
        updateRecords(expectedRecords);
        updateRecords(verified.captured.recordsByArticleId);
        verified = { ...verified, token: readDatabaseChangeToken() };
      }
      return result;
    }
  };
}

export type MirrorPlanCurrency = ReturnType<typeof createMirrorPlanCurrency>;
