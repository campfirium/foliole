// @vitest-environment node

import { readFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import process from 'node:process';

import { createServer, resolveConfig } from 'vite';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { withMainWindowContentSecurityPolicy } from '../../electron/contentSecurityPolicy.ts';

const CONFIG_FILE = path.resolve(process.cwd(), 'vite.companion.config.ts');
const ENTRY_FILE = path.resolve(process.cwd(), 'src/companion/index.html');

function parsePolicy(policy) {
  return new Map(policy.split(';').map((directive) => {
    const [name, ...sources] = directive.trim().split(/\s+/u);
    return [name, sources];
  }));
}

function readPolicyMeta(html) {
  return /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/u.exec(html)?.[1] ?? '';
}

async function transformEntry(command) {
  const config = await resolveConfig({ configFile: CONFIG_FILE, logLevel: 'silent' }, command);
  const plugin = config.plugins.find(({ name }) => name === 'companion-content-security-policy');
  return plugin.transformIndexHtml(readFileSync(ENTRY_FILE, 'utf8'));
}

let packagedHtml = '';
let server;
beforeAll(async () => {
  packagedHtml = await transformEntry('build');
  server = await createServer({
    configFile: CONFIG_FILE, logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] },
    // Hot reload is what the phone live reload and sandbox run with; the HTTP server never listens.
    server: { hmr: { server: createHttpServer() }, middlewareMode: true, watch: null }
  });
});
afterAll(() => server?.close());

it('restricts phone scripts at least as strictly as the packaged desktop window', () => {
  const desktop = parsePolicy(withMainWindowContentSecurityPolicy('file:///app/index.html')['Content-Security-Policy'][0]);
  const phone = parsePolicy(readPolicyMeta(packagedHtml));

  for (const directive of ['script-src', 'default-src', 'object-src', 'base-uri', 'worker-src', 'frame-src', 'child-src']) {
    expect(phone.get(directive), directive).toBeDefined();
    expect(desktop.get(directive), directive).toEqual(expect.arrayContaining(phone.get(directive)));
  }
  expect(phone.get('script-src')).not.toContain("'unsafe-inline'");
  expect(phone.get('script-src')).not.toContain("'unsafe-eval'");
  expect([...phone.keys()].filter(name => name.startsWith('script-src-'))).toEqual([]);
});

it('keeps remote article images and packaged attachments loadable on phones', () => {
  const phone = parsePolicy(readPolicyMeta(packagedHtml));
  expect(phone.get('img-src')).toEqual(expect.arrayContaining(["'self'", 'data:', 'blob:', 'https:', 'http:']));
  expect(phone.get('connect-src')).not.toContain('ws://127.0.0.1:*');
});

it('puts the policy ahead of every packaged script and keeps the entry free of inline scripts', () => {
  const policyAt = packagedHtml.indexOf('http-equiv="Content-Security-Policy"');
  const scripts = [...packagedHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gu)];
  expect(policyAt).toBeGreaterThan(0);
  expect(scripts.length).toBeGreaterThan(0);
  for (const script of scripts) {
    expect(script.index).toBeGreaterThan(policyAt);
    expect(script[1]).toContain('src="');
    expect(script[2].trim()).toBe('');
  }
  expect(packagedHtml).not.toMatch(/\son[a-z]+\s*=\s*"/u);
});

it('keeps dev server scripts running under the packaged script restriction', async () => {
  const html = await server.transformIndexHtml('/index.html', readFileSync(ENTRY_FILE, 'utf8'));
  const policyAt = html.indexOf('http-equiv="Content-Security-Policy"');
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gu)].filter(script => script[2].trim());

  expect(parsePolicy(readPolicyMeta(html)).get('script-src'))
    .toEqual(parsePolicy(readPolicyMeta(packagedHtml)).get('script-src'));
  expect(inline.length).toBeGreaterThan(0);
  for (const script of inline) expect(script.index).toBeLessThan(policyAt);
});
