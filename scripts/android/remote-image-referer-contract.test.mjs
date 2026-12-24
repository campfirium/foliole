// @vitest-environment node
import fs from 'node:fs';
import { expect, it } from 'vitest';

const java = fs.readFileSync('android/app/src/main/java/com/foliole/android/FolioleRemoteImageFiles.java', 'utf8');
const swift = fs.readFileSync('ios/App/App/FolioleRemoteImageFiles.swift', 'utf8');

// Both phone hosts send the article page's origin as Referer on an image request when the web app passes one;
// pages and downloads never carry it, and only a plain http(s) address without credentials is accepted.
it('Android passes the web app referer to image requests only', () => {
  expect(java).toContain('call.getString("referer")');
  expect(java).toContain('connection.setRequestProperty("Referer", referer)');
  expect(java).toMatch(/fetch\(required\(call, "url"\), MAX_BYTES, 15000, 30000, false, referer\(call\), null\)/);
  expect(java).toMatch(/PAGE_MAX_BYTES, 15000, 15000, true, null, call\.getString\("postJson"\)\)/);
  expect(java).toContain('Invalid referer');
});

it('iPhone passes the web app referer to image requests only', () => {
  expect(swift).toContain('call.getString("referer")');
  expect(swift).toContain('urlRequest.setValue(referer, forHTTPHeaderField: "Referer")');
  expect(swift).toMatch(/resource: 60, referer: referer\)/);
  expect(swift).toContain('Invalid referer');
  expect(swift).not.toMatch(/readPage[\s\S]{0,200}referer/);
});
