import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {after, beforeEach, test} from 'node:test';

import {packArchive, parseSums, sha256File} from '../scripts/gents-docs/bundle.mjs';
import {STAMP_FILE, resolveSource, sync} from '../scripts/sync-gents-docs.mjs';
import {FIXTURE} from './helpers.mjs';

const scratch = await mkdtemp(path.join(tmpdir(), 'gents-docs-test-'));
after(() => rm(scratch, {recursive: true, force: true}));

let site;
beforeEach(async () => {
  site = await mkdtemp(path.join(scratch, 'site-'));
  await writeFile(path.join(site, 'gents-release.json'), '{"tag":"v1.0.0-rc1"}\n');
});

const quiet = () => {};

/** A copy of the fixture bundle re-tagged, packed and summed like a release. */
async function releaseBundle(tag) {
  const dir = await mkdtemp(path.join(scratch, 'bundle-'));
  const src = path.join(dir, 'src');
  await mkdir(path.join(src, 'config'), {recursive: true});
  for (const file of ['cli.json', 'config/index.json', 'config/node.schema.json', 'config/inference-profile.schema.json']) {
    await writeFile(path.join(src, file), await readFile(path.join(FIXTURE, file)));
  }
  const version = tag.replace(/^v/, '');
  await writeFile(path.join(src, 'manifest.json'), JSON.stringify({schema: 1, tag, version, commit: 'bd502b00a890dfb5dbb945261807b2113f0ed3ee'}));
  const bundle = path.join(dir, `gents-docs-${version}.tar.gz`);
  packArchive(src, bundle);
  const sums = path.join(dir, 'SHA256SUMS-docs.txt');
  await writeFile(sums, `${await sha256File(bundle)}  ./${path.basename(bundle)}\n`);
  return {bundle, sums};
}

test('fixture source renders every page and stamps it', async () => {
  const stamp = await sync({env: {GENTS_DOCS_SOURCE: 'fixture'}, site, log: quiet});
  assert.equal(stamp.source, 'fixture');
  assert.equal(stamp.pin, 'v1.0.0-rc1');
  assert.deepEqual((await readdir(path.join(site, 'docs/reference/cli'))).sort(), ['_category_.json', 'config.md', 'index.md', 'service.md', 'version.md']);
  assert.deepEqual((await readdir(path.join(site, 'docs/reference/config'))).sort(), ['_category_.json', 'index.md', 'inference-profile.md', 'node.md']);
  assert.deepEqual(JSON.parse(await readFile(path.join(site, STAMP_FILE), 'utf8')), stamp);
});

test('a local release bundle renders when its tag matches the pin', async () => {
  const {bundle, sums} = await releaseBundle('v1.0.0-rc1');
  const stamp = await sync({args: {bundle, sums}, env: {}, site, log: quiet});
  assert.equal(stamp.source, 'release');
  assert.equal(stamp.tag, 'v1.0.0-rc1');
  const page = await readFile(path.join(site, 'docs/reference/cli/service.md'), 'utf8');
  assert.match(page, /Generated from the gents `v1\.0\.0-rc1` docs bundle/);
});

test('a checksum mismatch fails and leaves no generated reference', async () => {
  await sync({env: {GENTS_DOCS_SOURCE: 'fixture'}, site, log: quiet});
  const {bundle, sums} = await releaseBundle('v1.0.0-rc1');
  await writeFile(sums, `${'0'.repeat(64)}  ${path.basename(bundle)}\n`);
  await assert.rejects(sync({args: {bundle, sums}, env: {}, site, log: quiet}), /Checksum mismatch/);
  assert.ok(!existsSync(path.join(site, 'docs/reference/cli')));
  assert.ok(!existsSync(path.join(site, STAMP_FILE)));
});

test('a bundle for another tag is rejected', async () => {
  const {bundle, sums} = await releaseBundle('v1.0.0-rc2');
  await assert.rejects(
    sync({args: {bundle, sums}, env: {}, site, log: quiet}),
    /is for v1\.0\.0-rc2, but v1\.0\.0-rc1 is pinned/,
  );
  const stamp = await sync({args: {bundle, sums, 'expect-tag': 'v1.0.0-rc2'}, env: {}, site, log: quiet});
  assert.equal(stamp.tag, 'v1.0.0-rc2', '--expect-tag is the explicit override');
});

test('release source downloads from the pinned release and verifies it', async (t) => {
  const {bundle, sums} = await releaseBundle('v1.0.0-rc1');
  const assets = {
    'gents-docs-1.0.0-rc1.tar.gz': await readFile(bundle),
    'SHA256SUMS-docs.txt': await readFile(sums),
  };
  const requested = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requested.push(url);
    const body = assets[decodeURIComponent(url.split('/').pop())];
    return body ? new Response(body) : new Response('Not Found', {status: 404});
  });
  const stamp = await sync({env: {}, site, log: quiet});
  assert.equal(stamp.tag, 'v1.0.0-rc1');
  assert.ok(requested.every((url) => url.startsWith('https://github.com/gents-ai/gents/releases/download/v1.0.0-rc1/')));
});

test('a release without a docs bundle fails the build with a way out', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('Not Found', {status: 404}));
  await assert.rejects(
    sync({env: {GENTS_DOCS_SOURCE: 'release'}, site, log: quiet}),
    /must ship gents-docs-1\.0\.0-rc1\.tar\.gz and SHA256SUMS-docs\.txt[\s\S]*GENTS_DOCS_SOURCE=fixture/,
  );
  assert.ok(!existsSync(path.join(site, STAMP_FILE)));
});

test('source selection is explicit', () => {
  assert.deepEqual(resolveSource({args: {}, env: {}}), {kind: 'release'});
  assert.deepEqual(resolveSource({args: {}, env: {GENTS_DOCS_SOURCE: 'fixture'}}), {kind: 'fixture'});
  assert.throws(() => resolveSource({args: {}, env: {GENTS_DOCS_SOURCE: 'skip'}}), /must be "release" or "fixture"/);
  assert.throws(() => resolveSource({args: {bundle: 'x.tar.gz'}, env: {}}), /together/);
});

test('parseSums reads sha256sum output in either form', () => {
  const sums = parseSums(`${'a'.repeat(64)}  ./gents-docs-1.0.0.tar.gz\n${'B'.repeat(64)} *other.txt\n`);
  assert.equal(sums.get('gents-docs-1.0.0.tar.gz'), 'a'.repeat(64));
  assert.equal(sums.get('other.txt'), 'b'.repeat(64));
  assert.throws(() => parseSums('not a checksum line'), /Unreadable checksum line/);
});
