// Fetch, verify, extract and load a gents docs bundle (contract schema 1).
//
// Release assets: gents-docs-<version>.tar.gz (files at the archive root) and
// SHA256SUMS-docs.txt. The archive holds manifest.json, cli.json,
// config/index.json and config/<id>.schema.json.

import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {lstat, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';

export const BUNDLE_SCHEMA = 1;
export const SUMS_ASSET = 'SHA256SUMS-docs.txt';
export const RELEASE_REPO = 'gents-ai/gents';

const TAG = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export function versionOf(tag) {
  return tag.replace(/^v/, '');
}

export function bundleAsset(version) {
  return `gents-docs-${version}.tar.gz`;
}

export function assetUrl(tag, name) {
  return `https://github.com/${RELEASE_REPO}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(name)}`;
}

export async function readPin(file) {
  let pin;
  try {
    pin = JSON.parse(await readFile(file, 'utf8'));
  } catch (cause) {
    throw new Error(`Cannot read the gents release pin ${file}: ${cause.message}`);
  }
  if (!TAG.test(pin?.tag ?? '')) {
    throw new Error(`${file} must be {"tag": "vX.Y.Z[-pre]"}, got ${JSON.stringify(pin)}`);
  }
  return pin;
}

export async function download(url, dest) {
  let response;
  try {
    response = await fetch(url, {redirect: 'follow', signal: AbortSignal.timeout(120_000)});
  } catch (cause) {
    throw new Error(`Download failed for ${url}: ${cause.message}`);
  }
  if (response.status === 404) throw new Error(`Not found: ${url}`);
  if (!response.ok) throw new Error(`Download failed for ${url}: HTTP ${response.status}`);
  await writeFile(dest, Buffer.from(await response.arrayBuffer()));
}

/** Parse `sha256sum` output: "<hex>  <name>" or "<hex> *<name>", names may start with "./". */
export function parseSums(text) {
  const sums = new Map();
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line);
    if (!match) throw new Error(`Unreadable checksum line: ${JSON.stringify(raw)}`);
    sums.set(match[2].replace(/^\.\//, ''), match[1].toLowerCase());
  }
  return sums;
}

export function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

export async function verifyChecksum(file, sumsFile, name = path.basename(file)) {
  const sums = parseSums(await readFile(sumsFile, 'utf8'));
  const expected = sums.get(name);
  if (!expected) throw new Error(`${path.basename(sumsFile)} has no entry for ${name}`);
  const actual = await sha256File(file);
  if (actual !== expected) {
    throw new Error(`Checksum mismatch for ${name}: expected ${expected}, got ${actual}`);
  }
  return actual;
}

/** List archive members and refuse anything that could land outside the target. */
export function listArchive(file) {
  const out = execFileSync('tar', ['-tzf', file], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
  const entries = out.split('\n').filter(Boolean);
  for (const entry of entries) {
    if (entry.startsWith('/') || entry.split('/').includes('..')) {
      throw new Error(`Refusing unsafe archive entry ${JSON.stringify(entry)}`);
    }
  }
  return entries.map((entry) => entry.replace(/^\.\//, ''));
}

export function extractArchive(file, dir) {
  listArchive(file);
  execFileSync('tar', ['-xzf', file, '-C', dir], {stdio: ['ignore', 'ignore', 'pipe']});
}

/** Pack a bundle directory the way the release does: files at the archive root. */
export function packArchive(dir, file) {
  execFileSync('tar', ['-czf', file, '-C', dir, 'manifest.json', 'cli.json', 'config'], {
    env: {...process.env, COPYFILE_DISABLE: '1'},
    stdio: ['ignore', 'ignore', 'pipe'],
  });
}

async function readJson(root, relative) {
  const file = path.join(root, relative);
  let info;
  try {
    info = await lstat(file);
  } catch {
    throw new Error(`The docs bundle is missing ${relative}`);
  }
  if (!info.isFile()) throw new Error(`The docs bundle entry ${relative} is not a regular file`);
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (cause) {
    throw new Error(`The docs bundle entry ${relative} is not valid JSON: ${cause.message}`);
  }
}

export function checkManifest(manifest, expectedTag) {
  if (manifest?.schema !== BUNDLE_SCHEMA) {
    throw new Error(`Unsupported docs bundle schema ${JSON.stringify(manifest?.schema)}; this site renders schema ${BUNDLE_SCHEMA}`);
  }
  if (!TAG.test(manifest.tag ?? '')) throw new Error(`manifest.json tag ${JSON.stringify(manifest.tag)} is not a release tag`);
  if (manifest.version !== versionOf(manifest.tag)) {
    throw new Error(`manifest.json version ${JSON.stringify(manifest.version)} does not match tag ${manifest.tag}`);
  }
  if (typeof manifest.commit !== 'string' || !manifest.commit) throw new Error('manifest.json commit is missing');
  if (expectedTag && manifest.tag !== expectedTag) {
    throw new Error(`The docs bundle is for ${manifest.tag}, but ${expectedTag} is pinned`);
  }
}

/** Read every file the contract names from an extracted bundle. */
export async function loadBundle(root, expectedTag) {
  const manifest = await readJson(root, 'manifest.json');
  checkManifest(manifest, expectedTag);
  const cli = await readJson(root, 'cli.json');
  const configDir = await lstat(path.join(root, 'config')).catch(() => null);
  if (!configDir?.isDirectory()) throw new Error('The docs bundle has no config/ directory');
  const configIndex = await readJson(root, 'config/index.json');
  if (!Array.isArray(configIndex)) throw new Error('config/index.json must be an array');
  const schemas = new Map();
  for (const entry of configIndex) {
    const relative = String(entry?.schema ?? '');
    if (!/^config\/[A-Za-z0-9_-]+\.schema\.json$/.test(relative)) {
      throw new Error(`config/index.json names an unsafe schema path ${JSON.stringify(entry?.schema)}`);
    }
    schemas.set(entry.id, await readJson(root, relative));
  }
  return {manifest, cli, configIndex, schemas};
}
