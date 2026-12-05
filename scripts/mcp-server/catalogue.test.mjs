// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

// The product's own registry, loaded through Node's type stripping (the file has only type imports and no React or
// server import, so node --test loads it as the web app's unit tests do). Test-only: the server never reads it.
import { TEMPLATE_REGISTRY } from '../../apps/web/src/lib/templates.ts';
import { CATALOGUE_FILE, KINDS, TOOL_NAME, readTemplateCatalogue, validateCatalogue } from './src/catalogue.mjs';

const checkedIn = JSON.parse(readFileSync(CATALOGUE_FILE, 'utf8'));

function projectRegistry(registry) {
  const kinds = Object.entries(registry).map(([kind, templates]) => ({
    kind,
    templates: templates.length,
    template_ids: templates.map(({ id }) => id),
  }));
  return { total_templates: kinds.reduce((n, k) => n + k.templates, 0), kinds };
}

test('the checked-in projection equals TEMPLATE_REGISTRY (regenerate catalogue.json when this fails)', () => {
  const expected = projectRegistry(TEMPLATE_REGISTRY);
  assert.deepEqual(Object.keys(TEMPLATE_REGISTRY), KINDS);
  assert.deepEqual(checkedIn, expected);
  assert.deepEqual(readTemplateCatalogue(), expected);
  assert.ok(expected.total_templates >= KINDS.length, `read-proof: total_templates=${expected.total_templates}`);
});

test('projects only kinds, counts and ids: no label, description or ATS text', () => {
  const text = JSON.stringify(readTemplateCatalogue());
  let checked = 0;
  for (const templates of Object.values(TEMPLATE_REGISTRY)) {
    for (const { label, description, ats } of templates) {
      for (const value of [label, description, ats].filter(Boolean).flatMap(Object.values)) {
        assert.equal(text.includes(value), false, `projection leaks ${JSON.stringify(value)}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 0, 'read-proof: no registry text was checked');
  for (const entry of readTemplateCatalogue().kinds) {
    assert.deepEqual(Object.keys(entry), ['kind', 'templates', 'template_ids']);
  }
});

test('each call returns a fresh copy', () => {
  const first = readTemplateCatalogue();
  first.kinds[0].template_ids.push('mutated');
  first.total_templates = 0;
  assert.deepEqual(readTemplateCatalogue(), checkedIn);
});

test('fails closed on a malformed or inconsistent projection', () => {
  const variants = [
    (c) => ({ ...c, total_templates: c.total_templates + 1 }),
    (c) => ({ ...c, kinds: c.kinds.slice(1) }),
    (c) => ({ ...c, kinds: [...c.kinds].reverse() }),
    (c) => ({ ...c, kinds: [{ ...c.kinds[0], kind: 'resume' }, ...c.kinds.slice(1)] }),
    (c) => ({ ...c, kinds: [{ ...c.kinds[0], templates: 99 }, ...c.kinds.slice(1)] }),
    (c) => ({ ...c, kinds: [{ ...c.kinds[0], template_ids: ['base', 'base', 'clasico'] }, ...c.kinds.slice(1)] }),
    (c) => ({ ...c, kinds: [{ ...c.kinds[0], template_ids: ['base', '../x', 'https://x'] }, ...c.kinds.slice(1)] }),
    (c) => ({ ...c, kinds: [{ ...c.kinds[0], label: 'Básica' }, ...c.kinds.slice(1)] }),
    (c) => ({ ...c, owner: 'synthetic-owner' }),
    (c) => ({ ...c, total_templates: '9' }),
  ];
  for (const change of variants) {
    assert.throws(() => validateCatalogue(change(structuredClone(checkedIn))), /template catalogue/);
  }
  assert.deepEqual(validateCatalogue(structuredClone(checkedIn)), checkedIn);
});

test('stdio: one argument-free read tool, structured output, refusals, no network', async () => {
  // The child process gets a fetch and a socket layer that fail loudly: the tool must never need them.
  const guard = [
    "import net from 'node:net';",
    "globalThis.fetch = () => { throw new Error('network is forbidden in this test'); };",
    "net.connect = net.createConnection = () => { throw new Error('network is forbidden in this test'); };",
  ].join('\n');
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      '--import',
      `data:text/javascript,${encodeURIComponent(guard)}`,
      fileURLToPath(new URL('./src/cli.mjs', import.meta.url)),
    ],
    stderr: 'pipe',
  });
  const client = new Client({ name: 'fixture-client', version: '1.0.0' });
  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion()?.name, 'MADFAM CV template catalogue');

    const { tools } = await client.listTools();
    assert.equal(tools.length, 1);
    const [tool] = tools;
    assert.equal(tool.name, TOOL_NAME);
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
    assert.equal(tool.annotations.openWorldHint, false);
    assert.deepEqual(Object.keys(tool.inputSchema.properties ?? {}), []);
    assert.equal(tool.inputSchema.required, undefined);
    assert.deepEqual(Object.keys(tool.outputSchema.properties).sort(), ['kinds', 'total_templates']);

    const result = await client.callTool({ name: TOOL_NAME, arguments: {} });
    assert.notEqual(result.isError, true);
    assert.deepEqual(result.structuredContent, checkedIn);
    assert.deepEqual(JSON.parse(result.content[0].text), checkedIn);

    for (const args of [{ url: 'https://example.invalid/' }, { path: '/etc/passwd' }, { tenant: 'fixture' }]) {
      const refusal = await client.callTool({ name: TOOL_NAME, arguments: args });
      assert.equal(refusal.isError, true, `arguments ${JSON.stringify(args)} were accepted`);
      assert.equal(refusal.structuredContent, undefined);
    }

    const unknown = await client.callTool({ name: 'list_published_pages', arguments: {} });
    assert.equal(unknown.isError, true);
    assert.match(unknown.content[0].text, /not found/i);
  } finally {
    await client.close();
  }
});
