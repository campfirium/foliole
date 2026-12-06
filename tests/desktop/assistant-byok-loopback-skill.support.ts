import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { LoopbackRequest } from './assistant-byok-loopback.support';
import { expect } from './harness/fixtures';

export const SKILL_PROMPT = '帮我写周报';
export const SAVE_SKILL_PROMPT = '会议纪要以后都按这个格式写';
export const SAVED_SKILL_NAME = 'meeting-notes';
export const SAVED_SKILL_BODY = 'LOOPBACK-SAVED-SKILL-BODY';

// Writes a skill the way a person would by dropping a folder into the library.
export async function addLibrarySkill(libraryRoot: string, name: string, description: string, instructions: string) {
  const directory = path.join(libraryRoot, 'Widgets', 'Foliole Aide', 'Skills', name);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\n\n${instructions}\n`);
}

export function skillTurnChunks(hasSkill: boolean) {
  if (hasSkill) return [{ choices: [{ delta: { content: 'Loopback skill reply' }, finish_reason: 'stop' }] }];
  return [{ choices: [{ delta: { tool_calls: [
    { function: { arguments: '{"name":"weekly-report"}', name: 'read_skill' }, id: 'read-skill', index: 0, type: 'function' }
  ] }, finish_reason: 'tool_calls' }] }];
}

export function assertSkillRequests(requests: LoopbackRequest[], libraryRoot: string) {
  const [first, second] = requests;
  expect(JSON.stringify(first?.body.tools)).toContain('read_skill');
  expect(JSON.stringify(first?.body.messages)).toContain('weekly-report: 写周报时使用');
  expect(JSON.stringify(first?.body.messages)).not.toContain('LOOPBACK-SKILL-INSTRUCTIONS');
  expect(JSON.stringify(second?.body.messages)).toContain('LOOPBACK-SKILL-INSTRUCTIONS');
  expect(JSON.stringify(requests.map((request) => request.body))).not.toContain(libraryRoot);
}

export function saveSkillTurnChunks(hasToolResults: boolean) {
  if (hasToolResults) return [{ choices: [{ delta: { content: 'Loopback save reply' }, finish_reason: 'stop' }] }];
  const args = JSON.stringify({ body: SAVED_SKILL_BODY, description: '整理会议纪要时使用', name: SAVED_SKILL_NAME });
  return [{ choices: [{ delta: { tool_calls: [
    { function: { arguments: args, name: 'save_skill' }, id: 'save-skill', index: 0, type: 'function' }
  ] }, finish_reason: 'tool_calls' }] }];
}

export function savedSkillFile(libraryRoot: string) {
  return path.join(libraryRoot, 'Widgets', 'Foliole Aide', 'Skills', SAVED_SKILL_NAME, 'SKILL.md');
}

export async function readSavedSkill(libraryRoot: string) {
  return readFile(savedSkillFile(libraryRoot), 'utf8').catch(() => null);
}

export function assertSaveSkillRequests(requests: LoopbackRequest[], libraryRoot: string) {
  const [first, second] = requests;
  expect(JSON.stringify(first?.body.tools)).toContain('save_skill');
  expect(JSON.stringify(first?.body.messages)).toContain('save_skill');
  expect(JSON.stringify(second?.body.messages)).toContain('Saved.');
  expect(JSON.stringify(requests.map((request) => request.body))).not.toContain(libraryRoot);
}
