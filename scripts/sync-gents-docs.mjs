#!/usr/bin/env node
// Render the generated reference (docs/reference/cli, docs/reference/config)
// from a gents release docs bundle.
//
// Sources, in order of precedence:
//   --bundle <tar.gz> --sums <SHA256SUMS>   local files (or GENTS_DOCS_BUNDLE /
//                                           GENTS_DOCS_SUMS); the manifest tag must
//                                           match the pin unless --expect-tag says otherwise
//   GENTS_DOCS_SOURCE=fixture               the hand-written test fixture, for
//                                           content work and CI before a release
//                                           ships a bundle; pages say so
//   GENTS_DOCS_SOURCE=release (default)     the bundle on the pinned release in
//                                           gents-release.json
//
// Any failure exits non-zero and leaves no generated reference behind, so a
// build cannot ship stale or unverified pages.

import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

import {
  SUMS_ASSET,
  assetUrl,
  bundleAsset,
  download,
  extractArchive,
  loadBundle,
  packArchive,
  readPin,
  sha256File,
  verifyChecksum,
  versionOf,
} from './gents-docs/bundle.mjs';
import {renderCli} from './gents-docs/render-cli.mjs';
import {renderConfig} from './gents-docs/render-config.mjs';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FIXTURE_DIR = path.join(SITE, 'test', 'fixtures', 'gents-docs');
export const STAMP_FILE = '.gents-docs/stamp.json';
export const OUTPUT_DIRS = {cli: 'docs/reference/cli', config: 'docs/reference/config'};

/** Decide where the bundle comes from. Unknown values are errors, never a silent skip. */
export function resolveSource({args, env}) {
  const bundle = args.bundle ?? env.GENTS_DOCS_BUNDLE;
  const sums = args.sums ?? env.GENTS_DOCS_SUMS;
  if (bundle || sums) {
    if (!bundle || !sums) throw new Error('--bundle and --sums must be given together');
    return {kind: 'local', bundle: path.resolve(bundle), sums: path.resolve(sums)};
  }
  const source = env.GENTS_DOCS_SOURCE || 'release';
  if (source === 'fixture') return {kind: 'fixture'};
  if (source === 'release') return {kind: 'release'};
  throw new Error(`GENTS_DOCS_SOURCE must be "release" or "fixture", got ${JSON.stringify(source)}`);
}

/** Produce a verified bundle file + checksum file in `work`. */
async function obtain(source, pin, work) {
  if (source.kind === 'local') return {bundle: source.bundle, sums: source.sums, from: source.bundle};
  if (source.kind === 'fixture') {
    const manifest = JSON.parse(await readFile(path.join(FIXTURE_DIR, 'manifest.json'), 'utf8'));
    const bundle = path.join(work, bundleAsset(manifest.version));
    packArchive(FIXTURE_DIR, bundle);
    const sums = path.join(work, SUMS_ASSET);
    await writeFile(sums, `${await sha256File(bundle)}  ${path.basename(bundle)}\n`);
    return {bundle, sums, from: path.relative(SITE, FIXTURE_DIR), expectTag: manifest.tag};
  }
  const name = bundleAsset(versionOf(pin.tag));
  const bundle = path.join(work, name);
  const sums = path.join(work, SUMS_ASSET);
  try {
    await download(assetUrl(pin.tag, SUMS_ASSET), sums);
    await download(assetUrl(pin.tag, name), bundle);
  } catch (cause) {
    throw new Error(
      `${cause.message}\nThe gents ${pin.tag} release must ship ${name} and ${SUMS_ASSET}. ` +
        'For local content work, run with GENTS_DOCS_SOURCE=fixture.',
    );
  }
  return {bundle, sums, from: assetUrl(pin.tag, name)};
}

async function writeFiles(dir, files) {
  await mkdir(dir, {recursive: true});
  for (const file of files) await writeFile(path.join(dir, file.path), file.content);
}

export async function sync({args = {}, env = process.env, site = SITE, log = console.log} = {}) {
  const outputs = Object.values(OUTPUT_DIRS).map((dir) => path.join(site, dir));
  const stampFile = path.join(site, STAMP_FILE);
  // Clear first: a failed sync must not leave a previous reference behind.
  await Promise.all([...outputs, stampFile].map((target) => rm(target, {recursive: true, force: true})));

  const pin = await readPin(path.join(site, 'gents-release.json'));
  const source = resolveSource({args, env});
  const work = await mkdtemp(path.join(tmpdir(), 'gents-docs-'));
  try {
    const got = await obtain(source, pin, work);
    await verifyChecksum(got.bundle, got.sums);
    const extracted = path.join(work, 'extracted');
    await mkdir(extracted);
    extractArchive(got.bundle, extracted);
    const expectTag = args['expect-tag'] ?? got.expectTag ?? pin.tag;
    const {manifest, cli, configIndex, schemas} = await loadBundle(extracted, expectTag);

    const stamp = {
      source: source.kind === 'fixture' ? 'fixture' : 'release',
      pin: pin.tag,
      tag: manifest.tag,
      version: manifest.version,
      commit: manifest.commit,
    };
    const cliFiles = renderCli(cli, stamp);
    const configFiles = renderConfig(configIndex, schemas, stamp);
    await writeFiles(path.join(site, OUTPUT_DIRS.cli), cliFiles);
    await writeFiles(path.join(site, OUTPUT_DIRS.config), configFiles);
    await mkdir(path.dirname(stampFile), {recursive: true});
    await writeFile(stampFile, JSON.stringify(stamp, null, 2) + '\n');
    log(
      `gents docs: rendered ${manifest.tag} (${stamp.source}) from ${got.from}: ` +
        `${cliFiles.length - 2} CLI pages, ${configFiles.length - 2} config pages`,
    );
    return stamp;
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {values} = parseArgs({
    options: {bundle: {type: 'string'}, sums: {type: 'string'}, 'expect-tag': {type: 'string'}},
  });
  sync({args: values}).catch((error) => {
    console.error(`gents docs: ${error.message}`);
    process.exit(1);
  });
}
