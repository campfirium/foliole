// Finds the newest report of each maintenance entry under the artifacts root and
// summarises its date and status. Read-only; unreadable reports are counted, not fatal.

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';

function listDirectories(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

function readJson(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

/** Picks the candidate with the newest `date`; `candidates` yields { path, read() }. */
function newest(candidates) {
  let best = null;
  let unreadable = 0;
  for (const candidate of candidates) {
    if (!existsSync(candidate.path)) continue;
    const summary = candidate.read();
    if (!summary?.date) {
      unreadable += 1;
      continue;
    }
    if (!best || summary.date > best.date) best = { path: candidate.path, ...summary };
  }
  return best ? { ...best, unreadable } : { path: null, unreadable };
}

function summariseIntegration(report) {
  const results = report.results ?? [];
  const date = results.map((result) => result.finishedAt ?? result.startedAt).filter(Boolean).sort().at(-1);
  const failed = results.filter((result) => result.exitCode !== 0).map((result) => result.name);
  const changedOnly = report.sourceStable === false && report.exitCode === 1;
  let status = '通过';
  if (failed.length || (report.exitCode !== 0 && !changedOnly)) {
    status = `失败（${failed.join(', ') || `exit ${report.exitCode}`}）`;
  } else if (report.sourceStable !== true) {
    status = '场景通过，未确认固定版本';
  }
  const detail = `scope ${report.options?.scope ?? '?'}，${results.length} 个场景，sourceStable ${report.sourceStable}，exit ${report.exitCode}`;
  return { date, status, detail, revision: report.revision, exitCode: report.exitCode, sourceStable: report.sourceStable };
}

// Ledger notes may point to a task-specific directory. Never follow links outside the artifact root.
function recordedDirectory(root, run) {
  if (typeof run.note !== 'string') return null;
  const relative = run.note.match(/(?:^|\s)\.tmp\/artifacts\/([a-zA-Z0-9_./-]+)/u)?.[1];
  if (!relative || relative.split('/').some((part) => !part || part === '.' || part === '..')) return null;
  const directory = path.join(root, relative);
  try {
    if (realpathSync(directory) !== path.join(realpathSync(root), relative)) return null;
    return statSync(directory).isDirectory() ? directory : null;
  } catch {
    return null;
  }
}

function withRevision(summary, root, runs) {
  if (!summary.path) return summary;
  const directory = path.dirname(summary.path);
  const recorded = runs.findLast((run) => recordedDirectory(root, run) === directory);
  const mismatch = recorded?.revision && summary.revision && recorded.revision !== summary.revision;
  const warning = mismatch ? `，与台账版本 ${recorded.revision} 不一致` : '';
  return {
    ...summary,
    recordedRevision: recorded?.revision,
    detail: `${summary.detail}，开始版本 ${summary.revision ?? '未知'}${warning}`
  };
}

export function readSystemIntegrationReport(artifactsRoot, runs = []) {
  const root = path.join(artifactsRoot, 'system-integration');
  const latest = newest(listDirectories(root).map((name) => {
    const filePath = path.join(root, name, 'summary.json');
    return { path: filePath, read: () => { const report = readJson(filePath); return report && summariseIntegration(report); } };
  }));
  return withRevision(latest, artifactsRoot, runs);
}

function summariseDatabaseDirectory(directory) {
  const reports = readdirSync(directory, { withFileTypes: true })
    .filter((file) => file.isFile() && file.name.endsWith('.json'))
    .map((file) => readJson(path.join(directory, file.name)))
    .filter((report) => report?.integrity && report.capturedAt);
  if (reports.length === 0) return null;
  const broken = reports.filter((report) => !report.integrity.ok || report.foreignKeyViolationCount > 0);
  return {
    date: reports.map((report) => report.capturedAt).sort().at(-1),
    status: broken.length === 0 ? '完整性正常' : `完整性异常（${broken.map((report) => report.label).join(', ')}）`,
    detail: `库：${[...new Set(reports.map((report) => report.label))].join(', ')}`
  };
}

export function readDatabaseAuditReport(artifactsRoot, runs = []) {
  const root = path.join(artifactsRoot, 'quality-maintenance');
  const directories = new Set(listDirectories(root).map((name) => path.join(root, name, 'database')));
  for (const run of runs) {
    const recorded = recordedDirectory(artifactsRoot, run);
    if (recorded) directories.add(recorded);
  }
  return newest(Array.from(directories, (directory) => ({
    path: directory, read: () => statSync(directory).isDirectory() && summariseDatabaseDirectory(directory)
  })));
}

function summariseBenchmark(summary) {
  const manifest = summary.manifest ?? {};
  return {
    date: manifest.capturedAt,
    status: summary.verdict ?? '无 verdict',
    detail: `mode ${manifest.options?.mode ?? '?'}，规模 ${(manifest.options?.sizes ?? []).join('/')}`
  };
}

export function readBenchmarkReport(artifactsRoot) {
  return newest(listDirectories(artifactsRoot).filter((name) => name.startsWith('t285-')).map((name) => {
    const filePath = path.join(artifactsRoot, name, 'summary.json');
    return { path: filePath, read: () => { const report = readJson(filePath); return report && summariseBenchmark(report); } };
  }));
}

function summariseDrill(report) {
  const tests = report.tests ?? {};
  return {
    date: report.endedAt ?? report.startedAt,
    revision: report.candidate?.head,
    status: report.status ?? `exit ${report.exitCode}`,
    detail: `profile ${report.profile}，测试 ${tests.passed ?? '?'}/${tests.total ?? '?'}，candidateStable ${report.candidateStable}`
  };
}

export function readDrillReport(artifactsRoot, runs = []) {
  const root = path.join(artifactsRoot, 't286-drills');
  const latest = newest(listDirectories(root).map((name) => {
    const filePath = path.join(root, name, 'report.json');
    return { path: filePath, read: () => { const report = readJson(filePath); return report && summariseDrill(report); } };
  }));
  return withRevision(latest, artifactsRoot, runs);
}
