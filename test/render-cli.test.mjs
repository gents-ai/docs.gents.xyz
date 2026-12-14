import assert from 'node:assert/strict';
import {test} from 'node:test';

import {argName, renderCli, validateCli} from '../scripts/gents-docs/render-cli.mjs';
import {RELEASE_STAMP, danglingAnchors, fixtureJson, unsafeMdx} from './helpers.mjs';

const cli = await fixtureJson('cli.json');
const files = new Map(renderCli(cli, RELEASE_STAMP).map((f) => [f.path, f.content]));

test('one page per top-level command, without clap help', () => {
  assert.deepEqual([...files.keys()], ['_category_.json', 'index.md', 'service.md', 'config.md', 'version.md']);
});

test('nested subcommands are sections with stable anchors', () => {
  const page = files.get('service.md');
  assert.match(page, /^## `gents service install` \{\/\* #gents-service-install \*\/\}$/m);
  assert.match(page, /^### `gents service logs show` \{\/\* #gents-service-logs-show \*\/\}$/m);
  assert.ok(!page.includes('gents service help'), 'clap help subcommand is skipped');
  assert.ok(!page.includes('gents service logs help'));
  assert.deepEqual(danglingAnchors(page), []);
});

test('args tables carry defaults, env, possible values and requiredness', () => {
  const page = files.get('service.md');
  assert.match(page, /\| `-c, --ceiling <CEILING>` \| Required\.<br \/>Most host access/);
  assert.match(page, /Values: `readwrite`: Read and change files \\\| run commands; `readonly`; `meta-only`/);
  assert.match(page, /\| `--since <WHEN>` \| Start time; `1h` means an hour ago \| `1h` \| `GENTS_LOG_SINCE` \|/);
  assert.match(page, /\| `<UNIT>\.\.\.` \| Units to read \|/);
  assert.match(page, /\| `\[ROOT\]` \| Tool root/);
  assert.match(page, /Aliases: `svc`/);
});

test('global options are documented once, on the overview', () => {
  const overview = files.get('index.md');
  assert.match(overview, /\| `--home <HOME>` \| Node home directory, e\.g\. &lt;user&gt;\/&#123;name&#125;/);
  assert.match(overview, /\| `-v, --verbose` \| More output<br \/>Can be repeated\./);
  assert.match(overview, /## Options \{\/\* #options \*\/\}/);
  assert.match(overview, /\[`gents service`\]\(\.\/service\.md\)/);
  const service = files.get('service.md');
  assert.ok(!service.includes('--home'), 'propagated global arg is not repeated');
  assert.ok(!service.includes('--help'), 'clap help flag is not repeated');
  assert.match(service, /\[global options\]\(\.\/index\.md#options\)/);
});

test('long_about replaces about and keeps examples fenced', () => {
  const page = files.get('service.md');
  assert.equal(page.match(/Install the per-user service/g).length, 2, 'list entry + long_about, not about twice');
  assert.match(page, /```text\ngents service install --no-start\ngents service status\n```/);
});

test('missing usage falls back to the command path', () => {
  assert.match(files.get('config.md'), /```text\ngents config \[OPTIONS\]\n```/);
});

test('every page is MDX-safe and stamped', () => {
  for (const [name, content] of files) {
    if (!name.endsWith('.md')) continue;
    assert.deepEqual(unsafeMdx(content), [], name);
    assert.match(content, /Generated from the gents `v1\.0\.0-rc1` docs bundle/, name);
    assert.match(content, /custom_edit_url: null/, name);
  }
});

test('argName follows clap usage notation', () => {
  const base = {id: 'x', long: null, short: null, value_name: null, positional: false, multiple: false, required: false};
  assert.equal(argName({...base, positional: true, required: true, value_name: 'PATH'}), '`<PATH>`');
  assert.equal(argName({...base, positional: true, multiple: true}), '`[X]...`');
  assert.equal(argName({...base, long: 'out', short: 'o', value_name: 'FILE', multiple: true}), '`-o, --out <FILE>...`');
});

test('validateCli rejects a command tree that breaks the contract', () => {
  assert.throws(() => validateCli({name: 'gents', path: ['gents'], args: [], subcommands: [{name: '../x', path: ['gents', '../x'], args: [], subcommands: []}]}), /cannot be a file name/);
  assert.throws(() => validateCli({name: 'gents', path: ['gents'], args: {}, subcommands: []}), /args is not an array/);
});

test('before_help precedes usage and after_help follows the argument tables', () => {
  const withHelp = structuredClone(cli);
  const version = withHelp.subcommands.find((sub) => sub.name === 'version');
  version.before_help = 'Reads the running binary, not the node.';
  version.after_help = 'Examples:\n  gents version\n  gents version --json';
  const page = new Map(renderCli(withHelp, RELEASE_STAMP).map((f) => [f.path, f.content])).get('version.md');
  const before = page.indexOf('Reads the running binary, not the node.');
  const usage = page.indexOf('```', before);
  const after = page.indexOf('Examples:');
  assert.ok(before > 0 && before < usage, 'before_help sits above usage');
  assert.ok(after > usage, 'after_help sits below the tables');
  assert.match(page.slice(after), /```[^\n]*\ngents version\ngents version --json\n```/);
});

test('bundles without before_help/after_help still render', () => {
  assert.ok(!files.get('version.md').includes('undefined'));
});
