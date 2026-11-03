# docs.gents.xyz

User documentation for [Gents](https://github.com/gents-ai/gents), built with
[Docusaurus](https://docusaurus.io/). The site documents one gents release: the
tag in `gents-release.json`.

## Content

- `docs/*.mdx`: hand-written pages (install, first run, concepts, help).
  Release file names come from the pin through `src/components/GentsRelease.tsx`.
- `docs/reference/cli/` and `docs/reference/config/`: generated, gitignored.

## Generated reference

`scripts/sync-gents-docs.mjs` (Node 22, no dependencies) renders the reference
from the docs bundle attached to the pinned gents release:

1. Download `gents-docs-<version>.tar.gz` and `SHA256SUMS-docs.txt` from the
   release.
2. Verify the SHA-256, extract, and check that `manifest.json` names the
   pinned tag.
3. Render one page per top-level CLI command from `cli.json`, and one page per
   configuration schema listed in `config/index.json`.

Every generated page and the navbar carry the tag. `yarn build` and
`yarn start` run the sync first and fail if the bundle is missing or does not
verify.

Until a release ships a bundle, use the hand-written fixture in
`test/fixtures/gents-docs/`. The pages then say they were rendered from the
fixture:

```bash
GENTS_DOCS_SOURCE=fixture yarn build
```

To render a bundle you have locally:

```bash
node scripts/sync-gents-docs.mjs --bundle gents-docs-1.0.0-rc1.tar.gz --sums SHA256SUMS-docs.txt
```

## Development

```bash
yarn install
GENTS_DOCS_SOURCE=fixture yarn start
yarn test        # renderer and sync tests (node --test)
yarn typecheck
GENTS_DOCS_SOURCE=fixture yarn build
```

`onBrokenLinks` and `onBrokenAnchors` are `throw`, so a build fails on any
broken link.

## CI

`.github/workflows/docs.yml` installs, tests and builds on every push and pull
request. It sets `GENTS_DOCS_SOURCE: fixture` until the pinned release ships a
bundle; switch it to `release` then. A daily job finds the newest gents release
(prereleases included) with a docs bundle, builds against it, and opens a pull
request that bumps `gents-release.json`.

There is no deploy job; hosting is not decided.
