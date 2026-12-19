// @vitest-environment node

import { expect, it, vi } from 'vitest';

import { readStoredLibraryPath } from './storedLibraryPath.js';

function statFailing(code: string) {
  return vi.fn(() => { throw Object.assign(new Error(code), { code }); });
}

const present = () => ({});

it('ignores a path written for another operating system', () => {
  expect(readStoredLibraryPath('/Users/alice/Documents/Foliole/Import', 'win32', present)).toBeNull();
  expect(readStoredLibraryPath('/home/alice/Import', 'win32', present)).toBeNull();
  expect(readStoredLibraryPath('D:\\Foliole\\Import', 'darwin', present)).toBeNull();
});

it('keeps Windows drive and network share paths', () => {
  expect(readStoredLibraryPath('D:\\Foliole\\Import', 'win32', present)).toBe('D:\\Foliole\\Import');
  expect(readStoredLibraryPath('D:/Foliole/Import', 'win32', present)).toBe('D:\\Foliole\\Import');
  expect(readStoredLibraryPath('\\\\nas\\share\\Import', 'win32', present)).toBe('\\\\nas\\share\\Import');
});

it.each([
  ['darwin', '/Users/alice/Import', '/Users/alice'],
  ['linux', '/home/alice/Import', '/home/alice'],
  ['win32', 'C:\\Users\\alice\\Import', 'C:\\Users\\alice']
] as const)('ignores a home folder that does not exist on this %s computer', (platform, stored, home) => {
  const missing = statFailing('ENOENT');
  expect(readStoredLibraryPath(stored, platform, missing)).toBeNull();
  expect(missing).toHaveBeenCalledWith(home);
  expect(readStoredLibraryPath(stored, platform, present)).toBe(stored);
  expect(readStoredLibraryPath(stored, platform, statFailing('EPERM'))).toBe(stored);
});

it('keeps a folder on a drive that is not connected', () => {
  const missing = statFailing('ENOENT');
  expect(readStoredLibraryPath('/Volumes/Archive/Import', 'darwin', missing)).toBe('/Volumes/Archive/Import');
  expect(readStoredLibraryPath('E:\\Import', 'win32', missing)).toBe('E:\\Import');
});
