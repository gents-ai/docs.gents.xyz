import assert from 'node:assert/strict';
import {test} from 'node:test';

import {
  desktopAssets,
  hasDesktopAssets,
  hasDocsBundle,
  isEligibleRelease,
  pickRelease,
} from '../scripts/find-gents-release.mjs';

const release = (tag, published, {docs = true, desktop = true, draft = false, prerelease = false} = {}) => {
  const version = tag.slice(1);
  const assets = [{name: 'gents-x86_64-unknown-linux-gnu.tar.gz'}];
  if (docs) {
    assets.push({name: `gents-docs-${version}.tar.gz`}, {name: 'SHA256SUMS-docs.txt'});
  }
  if (desktop) {
    assets.push(...desktopAssets(version).map((name) => ({name})));
  }
  return {
    tag_name: tag,
    published_at: published,
    draft,
    prerelease,
    assets,
  };
};

test('a release needs both the bundle and its checksum file', () => {
  assert.ok(hasDocsBundle(release('v1.0.0', '2026-11-01T00:00:00Z')));
  assert.ok(!hasDocsBundle(release('v1.0.0', '2026-11-01T00:00:00Z', {docs: false})));
  assert.ok(!hasDocsBundle({tag_name: 'v1.0.0', assets: [{name: 'gents-docs-1.0.0.tar.gz'}]}));
});

test('desktop asset verification requires dmg, deb, and AppImage for the release version', () => {
  assert.ok(hasDesktopAssets(release('v1.0.0-rc6', '2026-12-14T00:00:00Z')));
  assert.ok(!hasDesktopAssets(release('v1.0.0-rc6', '2026-12-14T00:00:00Z', {desktop: false})));
  assert.ok(
    !hasDesktopAssets({
      tag_name: 'v1.0.0-rc6',
      assets: [
        {name: 'gents-desktop_1.0.0-rc6_aarch64.dmg'},
        {name: 'gents-desktop_1.0.0-rc6_amd64.deb'},
      ],
    }),
  );
  assert.ok(!isEligibleRelease(release('v1.0.0-rc6', '2026-12-14T00:00:00Z', {desktop: false})));
  assert.ok(
    isEligibleRelease(release('v1.0.0-rc6', '2026-12-14T00:00:00Z', {desktop: false}), {
      requireDesktop: false,
    }),
  );
});

test('picks the newest release with a bundle and desktop assets, prereleases included', () => {
  const releases = [
    release('v1.0.0-rc1', '2026-11-03T00:00:00Z', {docs: false, prerelease: true}),
    release('v1.0.0-rc2', '2026-11-10T00:00:00Z', {prerelease: true}),
    release('v0.21.0', '2026-10-23T00:00:00Z'),
  ];
  assert.equal(pickRelease(releases, 'v1.0.0-rc1'), 'v1.0.0-rc2');
});

test('skips staggered builds missing desktop installers by default', () => {
  const releases = [
    release('v1.0.0-rc6', '2026-12-14T00:00:00Z', {docs: true, desktop: false}),
    release('v1.0.0-rc5', '2026-12-10T00:00:00Z', {docs: true, desktop: true}),
  ];
  assert.equal(pickRelease(releases, 'v1.0.0-rc5'), null);
  assert.equal(pickRelease(releases, 'v1.0.0-rc5', {requireDesktop: false}), 'v1.0.0-rc6');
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
  const pinnedNewer = [
    release('v1.0.0-rc3', '2026-11-20T00:00:00Z', {docs: false}),
    release('v1.0.0-rc2', '2026-11-10T00:00:00Z'),
  ];
  assert.equal(pickRelease(pinnedNewer, 'v1.0.0-rc3'), null);
  const pinnedWithoutDesktop = [
    release('v1.0.0-rc6', '2026-12-14T00:00:00Z', {docs: true, desktop: false}),
    release('v1.0.0-rc5', '2026-12-10T00:00:00Z', {docs: true, desktop: true}),
  ];
  assert.equal(pickRelease(pinnedWithoutDesktop, 'v1.0.0-rc6'), null);
});
