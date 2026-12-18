import { expect, it } from 'vitest';

import { closeProposal } from './close-dependency-proposals.mjs';

const reviewed = 'a'.repeat(40);

function fakeExec({ head = reviewed, tip = reviewed, open = '[]' } = {}) {
  const calls = [];
  let state = 'OPEN';
  let branch = tip;
  const exec = (command, args) => {
    calls.push(`${command} ${args.join(' ')}`);
    if (args[1] === 'view') {
      return JSON.stringify({ author: { login: 'app/renovate' }, baseRefName: 'dev', headRefName: 'renovate/x',
        headRefOid: head, isCrossRepository: false, state });
    }
    if (args[1] === 'close') state = 'CLOSED';
    if (args[1] === 'list') return open;
    if (args[0] === 'ls-remote') return branch ? `${branch}\trefs/heads/renovate/x` : '';
    if (args[0] === 'push') branch = '';
    return '';
  };
  return { calls, exec };
}

const close = (fake) => closeProposal({ comment: 'done', exec: fake.exec, number: 7, reviewed });

it('closes a reviewed proposal and deletes its branch under the reviewed head', () => {
  const fake = fakeExec();
  expect(close(fake)).toBe('#7 closed; branch deleted');
  expect(fake.calls).toContain(`git push --no-verify --force-with-lease=refs/heads/renovate/x:${reviewed} `
    + 'origin :refs/heads/renovate/x');
});

it('leaves a proposal that moved since review untouched', () => {
  const fake = fakeExec({ head: 'b'.repeat(40) });
  expect(() => close(fake)).toThrow('review it again');
  expect(fake.calls).toHaveLength(1);
});

it('keeps a branch that moved or is still in use', () => {
  expect(close(fakeExec({ tip: 'b'.repeat(40) }))).toContain('kept: moved');
  expect(close(fakeExec({ open: '[{"number":9}]' }))).toContain('kept: an open PR');
});
