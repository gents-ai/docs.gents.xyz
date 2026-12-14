# docs.gents.xyz

User, developer, and operator documentation for [Gents](https://github.com/gents-ai/gents), built with [Docusaurus](https://docusaurus.io/). The site documents the release pinned in `gents-release.json`.

## Content layout

- `docs/*.mdx`: Get Started pages (`intro`, `install`, `first-run`, `get-help`). Release filenames come from `gents-release.json` through `src/components/GentsRelease.tsx`.
- `docs/components/*.mdx`: Architecture & Components pages covering the layered Rust core, DefraDB ACP, Inference, Packs, Automation, and Clients.
- `docs/operations/*.mdx`: Release signing, notarization, and publishing runbooks.
- `docs/reference/cli/` and `docs/reference/config/`: Generated from the pinned release bundle (gitignored).

## Writing style (~80% ASD-STE100)

Hand-written pages follow an ~80% ASD-STE100 (Simplified Technical English) standard:

- Keep sentences short and direct: aim for 20 words or fewer in procedures and 25 words or fewer in descriptions.
- Use active voice and present tense. Start procedural steps with an imperative verb (`Run`, `Open`, `Select`, `Verify`). Put one action in each sentence.
- Use canonical Gents vocabulary with zero synonym drift: `Node`, `Agent`, `Session`, `Request`, `Tool Call`, `Pack`, `Plugin`, `Document`, `Goal`, `Delegation`, `ACP`, `User`, `The Engineer`. Use `service` only for the OS background service and `host` only for the machine or OS environment.
- Omit filler, hedging, and promotional adjectives.
- Structure component pages consistently: **Purpose**, **Core objects and state**, **Boundaries and invariants**, **How it works**, and **Related reference**.
- Verify every CLI flag, endpoint, schema field, and invariant against the `gents` repository and the synced release docs bundle.

## Generated reference

`scripts/sync-gents-docs.mjs` (Node 22, zero dependencies) renders the reference from the docs bundle on the release pinned in `gents-release.json`:

1. Download `gents-docs-<version>.tar.gz` and `SHA256SUMS-docs.txt` from the pinned release.
2. Verify the SHA-256 checksum, extract the archive, and check that `manifest.json` matches the pinned tag.
3. Render one page per top-level CLI command from `cli.json` and one page per configuration schema from `config/index.json`.

Every generated page and the navbar display the pinned tag. `yarn build` and `yarn start` run `sync-gents-docs.mjs` first and fail if the bundle is missing or fails verification.

To work offline against the test fixture:

```bash
GENTS_DOCS_SOURCE=fixture yarn build
```

To render a local docs bundle:

```bash
node scripts/sync-gents-docs.mjs --bundle gents-docs-1.0.0-rc6.tar.gz --sums SHA256SUMS-docs.txt
```

## Development

```bash
yarn install --frozen-lockfile
GENTS_DOCS_SOURCE=release yarn start
yarn test        # renderer, release-picker, and sync tests (node --test)
yarn typecheck
GENTS_DOCS_SOURCE=release yarn build
```

`onBrokenLinks` and `onBrokenAnchors` are set to `throw`, so builds fail on any broken internal link or anchor.

## CI and deployment

`.github/workflows/docs.yml` runs on every push to `main`, pull request, daily schedule, `workflow_dispatch`, and `repository_dispatch` (`gents-release-docs`):

- **`build`**: Runs `yarn test`, `yarn typecheck`, and `GENTS_DOCS_SOURCE=release yarn build`. On `main` and `workflow_dispatch`, uploads `build/` as a GitHub Pages artifact.
- **`deploy`**: Deploys the Pages artifact to `docs.gents.xyz` (`static/CNAME`) via `actions/deploy-pages@v4`.
- **`bump-release`**: Runs `scripts/find-gents-release.mjs --write` to find the newest `gents` release shipping both a docs bundle and desktop installers (`.dmg`, `.deb`, `.AppImage`), verifies the build, and opens a pull request updating `gents-release.json`.
