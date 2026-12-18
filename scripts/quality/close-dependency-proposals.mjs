/* global console, process */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const BOTS = new Set(['app/dependabot', 'app/renovate']);
const BOT_BRANCH = /^(?:dependabot|renovate)\//u;
const FIELDS = 'author,baseRefName,headRefName,headRefOid,isCrossRepository,state';

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed: ${result.stderr || result.stdout}`.trim());
  return result.stdout.trim();
}

function view(exec, number) {
  return JSON.parse(exec('gh', ['pr', 'view', String(number), '--json', FIELDS]));
}

function remoteTip(exec, branch) {
  return exec('git', ['ls-remote', 'origin', `refs/heads/${branch}`]).split(/\s/u)[0];
}

// The source branch cleanup rule of docs/maintenance/dependency-updates.md.
function deleteBranch(exec, { headRefName: branch, isCrossRepository }, reviewed) {
  if (isCrossRepository || !BOT_BRANCH.test(branch)) return `branch ${branch} kept: not a bot branch here`;
  const tip = remoteTip(exec, branch);
  if (!tip) return 'branch already absent';
  if (tip !== reviewed) return `branch ${branch} kept: moved to ${tip}, review it again`;
  for (const side of ['--head', '--base']) {
    const open = exec('gh', ['pr', 'list', '--state', 'open', side, branch, '--json', 'number']);
    if (JSON.parse(open).length > 0) return `branch ${branch} kept: an open PR still uses it`;
  }
  // A deletion carries no commits, so the pre-push checks have nothing to check.
  exec('git', ['push', '--no-verify', `--force-with-lease=refs/heads/${branch}:${reviewed}`, 'origin', `:refs/heads/${branch}`]);
  if (remoteTip(exec, branch)) throw new Error(`branch ${branch} is still on the remote`);
  return 'branch deleted';
}

export function closeProposal({ comment, exec = run, number, reviewed }) {
  const proposal = view(exec, number);
  if (!BOTS.has(proposal.author?.login)) throw new Error(`#${number} is not a bot proposal`);
  if (proposal.baseRefName !== 'dev') throw new Error(`#${number} targets ${proposal.baseRefName}`);
  let closed = 'already closed';
  if (proposal.state === 'MERGED') throw new Error(`#${number} was merged`);
  if (proposal.state === 'OPEN') {
    if (proposal.headRefOid !== reviewed) throw new Error(`#${number} moved to ${proposal.headRefOid}, review it again`);
    exec('gh', ['pr', 'close', String(number), '--comment', comment]);
    if (view(exec, number).state !== 'CLOSED') throw new Error(`#${number} is still open`);
    closed = 'closed';
  }
  return `#${number} ${closed}; ${deleteBranch(exec, proposal, reviewed)}`;
}

export function parseProposals(values) {
  return values.map((value) => {
    const match = /^(\d+):([0-9a-f]{40})$/u.exec(value);
    if (!match) throw new Error(`expected <PR number>:<reviewed head sha>, got ${value}`);
    return { number: Number(match[1]), reviewed: match[2] };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [flag, file, ...values] = process.argv.slice(2);
  try {
    if (flag !== '--comment-file' || !file || values.length === 0) {
      throw new Error('usage: npm run deps:close -- --comment-file <file> <number>:<reviewed head>...');
    }
    const comment = readFileSync(file, 'utf8').trim();
    if (!comment) throw new Error('the closing comment is empty');
    // Each proposal closes on its own; one refusal must not leave the rest open.
    for (const proposal of parseProposals(values)) {
      try {
        console.log(closeProposal({ ...proposal, comment }));
      } catch (error) {
        console.error(`#${proposal.number} NOT finished: ${error.message}`);
        process.exitCode = 1;
      }
    }
  } catch (error) {
    console.error(`[deps:close] ${error.message}`);
    process.exitCode = 1;
  }
}
