#!/usr/bin/env node
// Find the newest gents release (prereleases included) that ships a docs
// bundle (and, by default, the desktop installers linked from the install
// page), and report it when it is newer than the tag in gents-release.json.
//
//   node scripts/find-gents-release.mjs                 print the tag to bump to, or nothing
//   node scripts/find-gents-release.mjs --write         also rewrite gents-release.json
//   node scripts/find-gents-release.mjs --docs-only     do not require desktop installer assets
//
// In GitHub Actions the tag is also written to $GITHUB_OUTPUT as `tag=`.

import {appendFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

import {RELEASE_REPO, SUMS_ASSET, bundleAsset, readPin, versionOf} from './gents-docs/bundle.mjs';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function desktopAssets(version) {
  return [
    `gents-desktop_${version}_aarch64.dmg`,
    `gents-desktop_${version}_amd64.deb`,
    `gents-desktop_${version}_x86_64.AppImage`,
  ];
}

export function hasDocsBundle(release) {
  const names = new Set((release.assets ?? []).map((asset) => asset.name));
  return names.has(bundleAsset(versionOf(release.tag_name))) && names.has(SUMS_ASSET);
}

export function hasDesktopAssets(release) {
  const names = new Set((release.assets ?? []).map((asset) => asset.name));
  return desktopAssets(versionOf(release.tag_name)).every((asset) => names.has(asset));
}

export function isEligibleRelease(release, {requireDesktop = true} = {}) {
  return hasDocsBundle(release) && (!requireDesktop || hasDesktopAssets(release));
}

/**
 * @param releases GitHub REST release objects
 * @param pinnedTag Currently pinned release tag from gents-release.json
 * @param options.requireDesktop Require desktop installers (.dmg, .deb, .AppImage)
 *   alongside the docs bundle so staggered builds do not produce broken download links.
 * @returns the tag to pin, or null when the pin is already the newest eligible release
 */
export function pickRelease(releases, pinnedTag, {requireDesktop = true} = {}) {
  const published = releases.filter((release) => !release.draft && release.published_at);
  const newest = published
    .filter((release) => isEligibleRelease(release, {requireDesktop}))
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))[0];
  if (!newest || newest.tag_name === pinnedTag) return null;
  const pinned = published.find((release) => release.tag_name === pinnedTag);
  // Never move the pin backwards, even if the pinned release lacks a bundle or desktop assets.
  if (pinned && Date.parse(pinned.published_at) >= Date.parse(newest.published_at)) return null;
  return newest.tag_name;
}

export async function fetchReleases({token = process.env.GITHUB_TOKEN, pages = 3} = {}) {
  const headers = {accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28'};
  if (token) headers.authorization = `Bearer ${token}`;
  const releases = [];
  for (let page = 1; page <= pages; page++) {
    const url = `https://api.github.com/repos/${RELEASE_REPO}/releases?per_page=100&page=${page}`;
    const response = await fetch(url, {headers, signal: AbortSignal.timeout(60_000)});
    if (!response.ok) throw new Error(`GitHub API ${url}: HTTP ${response.status}`);
    const batch = await response.json();
    releases.push(...batch);
    if (batch.length < 100) break;
  }
  return releases;
}

async function main() {
  const {values} = parseArgs({
    options: {
      write: {type: 'boolean', default: false},
      'require-desktop': {type: 'boolean', default: true},
      'docs-only': {type: 'boolean', default: false},
    },
  });
  const requireDesktop = values['docs-only'] ? false : values['require-desktop'];
  const pinFile = path.join(SITE, 'gents-release.json');
  const pin = await readPin(pinFile);
  const releases = await fetchReleases();
  const tag = pickRelease(releases, pin.tag, {requireDesktop});
  if (!tag) {
    const requirement = requireDesktop
      ? 'a docs bundle and desktop installers'
      : 'a docs bundle';
    console.error(
      releases.some((release) => isEligibleRelease(release, {requireDesktop}))
        ? `gents-release.json (${pin.tag}) is already at or ahead of the newest release with ${requirement}`
        : `No ${RELEASE_REPO} release ships ${requirement} yet; keeping ${pin.tag}`,
    );
    return;
  }
  console.log(tag);
  if (values.write) await writeFile(pinFile, JSON.stringify({tag}) + '\n');
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `tag=${tag}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`find-gents-release: ${error.message}`);
    process.exit(1);
  });
}
