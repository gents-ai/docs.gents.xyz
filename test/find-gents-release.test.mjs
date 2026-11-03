import assert from 'node:assert/strict';
import {test} from 'node:test';

import {hasDocsBundle, pickRelease} from '../scripts/find-gents-release.mjs';

const release = (tag, published, {docs = true, draft = false, prerelease = false} = {}) => ({
  tag_name: tag,
  published_at: published,
  draft,
  prerelease,
  assets: docs
    ? [{name: `gents-docs-${tag.slice(1)}.tar.gz`}, {name: 'SHA256SUMS-docs.txt'}, {name: 'gents-x86_64-unknown-linux-gnu.tar.gz'}]
    : [{name: 'gents-x86_64-unknown-linux-gnu.tar.gz'}],
});

test('a release needs both the bundle and its checksum file', () => {
  assert.ok(hasDocsBundle(release('v1.0.0', '2026-11-01T00:00:00Z')));
  assert.ok(!hasDocsBundle(release('v1.0.0', '2026-11-01T00:00:00Z', {docs: false})));
  assert.ok(!hasDocsBundle({tag_name: 'v1.0.0', assets: [{name: 'gents-docs-1.0.0.tar.gz'}]}));
});

test('picks the newest release with a bundle, prereleases included', () => {
  const releases = [
    release('v1.0.0-rc1', '2026-11-03T00:00:00Z', {docs: false, prerelease: true}),
    release('v1.0.0-rc2', '2026-11-10T00:00:00Z', {prerelease: true}),
    release('v0.21.0', '2026-10-23T00:00:00Z'),
  ];
  assert.equal(pickRelease(releases, 'v1.0.0-rc1'), 'v1.0.0-rc2');
});

test('ignores drafts and releases without bundles', () => {
  const releases = [
    release('v1.0.0', '2026-11-20T00:00:00Z', {draft: true}),
    release('v1.0.0-rc3', '2026-11-15T00:00:00Z', {docs: false}),
    release('v1.0.0-rc1', '2026-11-03T00:00:00Z', {docs: false}),
  ];
  assert.equal(pickRelease(releases, 'v1.0.0-rc1'), null);
});

test('never moves the pin backwards or to itself', () => {
  const releases = [release('v1.0.0-rc2', '2026-11-10T00:00:00Z'), release('v1.0.0-rc1', '2026-11-03T00:00:00Z')];
  assert.equal(pickRelease(releases, 'v1.0.0-rc2'), null);
  const pinnedNewer = [release('v1.0.0-rc3', '2026-11-20T00:00:00Z', {docs: false}), release('v1.0.0-rc2', '2026-11-10T00:00:00Z')];
  assert.equal(pickRelease(pinnedNewer, 'v1.0.0-rc3'), null);
});
