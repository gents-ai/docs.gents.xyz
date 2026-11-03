import assert from 'node:assert/strict';
import {test} from 'node:test';

import {foldSubstitutions, renderConfig, validateConfigIndex} from '../scripts/gents-docs/render-config.mjs';
import {RELEASE_STAMP, danglingAnchors, fixtureJson, unsafeMdx} from './helpers.mjs';

const index = await fixtureJson('config/index.json');
const schemas = new Map();
for (const entry of index) schemas.set(entry.id, await fixtureJson(entry.schema));
const files = new Map(renderConfig(index, schemas, RELEASE_STAMP).map((f) => [f.path, f.content]));
const node = files.get('node.md');

const row = (field) => node.split('\n').find((line) => line.startsWith(`| \`${field}\` |`));

test('one page per schema plus an overview', () => {
  assert.deepEqual([...files.keys()], ['_category_.json', 'index.md', 'node.md', 'inference-profile.md']);
  assert.match(files.get('index.md'), /\[Node configuration\]\(\.\/node\.md\)/);
});

test('fields show type, requiredness, default and description', () => {
  assert.equal(row('name'), '| `name` | string | yes |  | Display name of the node.<br />Constraints: at least 1 character. |');
  assert.match(row('auth'), /\| \[`Auth`\]\(#type-auth\) \| yes \|/);
  assert.match(row('max_sessions'), /\| integer \(uint32\) \| no \| `16` \| Constraints: maximum 1024\. \|/);
  assert.match(row('legacy_port'), /\*\*Deprecated\.\*\*/);
});

test('$ref resolves to a linked type section', () => {
  assert.match(row('tool_ceiling'), /\| \[`ToolCeiling`\]\(#type-toolceiling\) \| no \| `"readwrite"` \|/);
  assert.match(node, /### `ToolCeiling` \{\/\* #type-toolceiling \*\/\}/);
  assert.match(node, /\| `"meta-only"` \| No host files or commands\. \|/);
});

test('options, arrays, maps and inline objects', () => {
  assert.match(row('listen'), /\| \[`Listen`\]\(#type-listen\) or null \|/);
  assert.match(row('tool_root'), /\| string or null \| no \| `null` \|/);
  assert.match(row('peers'), /\| array of \[`Peer`\]\(#type-peer\) \| no \| `\[\]` \|/);
  assert.match(row('labels'), /\| map of string to string \|/);
  assert.match(row('limits'), /\[`NodeConfig\.limits`\]\(#type-nodeconfig-limits\)/);
  assert.match(node, /No other keys are allowed\./);
});

test('enum values list inline when there is no named type', () => {
  assert.match(row('log_level'), /Values: `"error"`; `"warn"`; `"info"`; `"debug"`/);
});

test('tagged unions become variant tables with their own sections', () => {
  assert.match(node, /\| `kind: "token"` \| \[`Auth \(kind: "token"\)`\]\(#type-auth-kind-token\) \| A bearer token read from a file\. \|/);
  assert.match(node, /\| `Oidc` \| \[`Auth \(Oidc\)`\]\(#type-auth-oidc\) \|/);
  assert.match(node, /### `Oidc` \{\/\* #type-oidc \*\/\}/);
});

test('recursive and unreferenced definitions are each documented once', () => {
  assert.equal(node.match(/### `Peer` /g).length, 1);
  assert.match(node, /\| `via` \| \[`Peer`\]\(#type-peer\) or null \|/);
  assert.match(node, /### `Unreferenced`/);
});

test('descriptions are escaped and fenced code survives', () => {
  assert.match(row('tool_root'), /e\.g\. &lt;home&gt;\/&#123;work&#125;\.<br \/><br \/>Must be `null`/);
  assert.match(node, /```text\ndid:key:z6Mk\.\.\. at https:\/\/node\.example:8787\n```/);
});

test('every link resolves and every page is MDX-safe and stamped', () => {
  for (const [name, content] of files) {
    if (!name.endsWith('.md')) continue;
    assert.deepEqual(danglingAnchors(content), [], name);
    assert.deepEqual(unsafeMdx(content), [], name);
    assert.match(content, /`v1\.0\.0-rc1` docs bundle/, name);
  }
});

test('validateConfigIndex enforces the contract', () => {
  const ok = {id: 'node', title: 'Node', description: '', schema: 'config/node.schema.json'};
  assert.doesNotThrow(() => validateConfigIndex([ok]));
  assert.throws(() => validateConfigIndex([{...ok, schema: 'config/../x.json'}]), /must be "config\/node\.schema\.json"/);
  assert.throws(() => validateConfigIndex([{...ok, id: '../x'}]), /not a safe page id/);
  assert.throws(() => validateConfigIndex([ok, ok]), /duplicated/);
});

test('boolean schemas render as any and never', () => {
  const entry = {id: 'free', title: 'Free', description: null, schema: 'config/free.schema.json'};
  const schema = {
    type: 'object',
    required: ['kind'],
    properties: {
      kind: {const: 'free'},
      value: true,
      either: {oneOf: [true, {const: 'x'}]},
      blocked: false,
    },
  };
  const [, , page] = renderConfig([entry], new Map([['free', schema]]), RELEASE_STAMP).map((f) => f.content);
  const line = (field) => page.split('\n').find((l) => l.startsWith(`| \`${field}\` |`));
  assert.match(line('value'), /\| any \|/);
  assert.match(line('either'), /\| any or `"x"` \|/);
  assert.match(line('blocked'), /\| never \|/);
});

test('a ${VAR} substitution member folds into a note under the real values', () => {
  const substitution = {type: 'string', pattern: '(^|[^$])(\\$\\$)*\\$\\{[^}]*\\}'};
  const schema = {
    type: 'object',
    required: ['provider_kind'],
    properties: {provider_kind: {$ref: '#/$defs/Kind'}, mode: {anyOf: [{type: 'string', enum: ['a', 'b']}, substitution]}},
    $defs: {Kind: {anyOf: [{type: 'string', enum: ['OpenAiCompatible', 'OpenRouter']}, substitution]}},
  };
  assert.deepEqual(foldSubstitutions(schema.$defs.Kind), {
    type: 'string',
    enum: ['OpenAiCompatible', 'OpenRouter'],
    'x-gents-notes': ['Also accepts ${VAR} or ${VAR:-default}, substituted when the pack loads.'],
  });
  const entry = {id: 'backend', title: 'Backend', description: null, schema: 'config/backend.schema.json'};
  const page = renderConfig([entry], new Map([['backend', schema]]), RELEASE_STAMP)[2].content;
  assert.ok(!page.includes('variant 2'), 'the substitution is not shown as a variant');
  assert.match(page, /\| `"OpenAiCompatible"` \|/);
  assert.match(page, /Also accepts `\$\{VAR\}` or `\$\{VAR:-default\}`, substituted when the pack loads\./);
  const mode = page.split('\n').find((line) => line.startsWith('| `mode` |'));
  assert.match(mode, /Values: `"a"`; `"b"`<br \/>Also accepts/);
  assert.equal(schema.$defs.Kind.anyOf.length, 2, 'the input schema is not mutated');
});

test('annotated helper members fold into notes, and variants are named by their discriminator', () => {
  const trimmed = 'Surrounding whitespace is trimmed; blank means create.';
  const substitution = 'A ${VAR} or ${VAR:-default} substitution, resolved from the environment when the pack loads.';
  const helper = (note) => ({type: 'string', pattern: '^\\s*x\\s*$', 'x-gents-note': note});
  const schema = {
    type: 'object',
    properties: {entries: {type: 'array', items: {$ref: '#/$defs/SurfaceToolDecl'}}},
    $defs: {
      WriteToolDecl: {type: 'object', properties: {collection: {type: 'string'}}, required: ['collection']},
      QueryToolDecl: {type: 'object', properties: {collection: {type: 'string'}}, required: ['collection']},
      SurfaceToolDecl: {
        anyOf: [
          {allOf: [{$ref: '#/$defs/WriteToolDecl'}], properties: {kind: {anyOf: [{enum: ['create', 'write', null]}, helper(trimmed), helper(substitution)]}}},
          {allOf: [{$ref: '#/$defs/QueryToolDecl'}], properties: {kind: {anyOf: [{enum: ['query', 'read']}, helper(trimmed), helper(substitution)]}}, required: ['kind']},
        ],
      },
    },
  };
  const entry = {id: 'surface', title: 'Surface', description: null, schema: 'config/surface.schema.json'};
  const page = renderConfig([entry], new Map([['surface', schema]]), RELEASE_STAMP)[2].content;
  // Pipes inside a table cell are escaped, so the labels read `"create" \| "write"` in the source.
  assert.ok(page.includes('| `kind: "create" \\| "write" (or omitted)` | [`WriteToolDecl`]'), 'write variant named by kind');
  assert.ok(page.includes('| `kind: "query" \\| "read"` | [`QueryToolDecl`]'), 'query variant named by kind');
  assert.match(page, /`kind`: Surrounding whitespace is trimmed; blank means create\./);
  assert.ok(!page.includes('variant 1') && !page.includes('pattern'), 'no anonymous variants or raw patterns');
  assert.deepEqual(unsafeMdx(page), []);
});

test('${VAR} examples inside notes render once as code', () => {
  const schema = {type: 'object', properties: {mode: {anyOf: [{enum: ['a']}, {type: 'string', pattern: 'x', 'x-gents-note': 'A ${VAR} substitution.'}]}}};
  const entry = {id: 'm', title: 'M', description: null, schema: 'config/m.schema.json'};
  const page = renderConfig([entry], new Map([['m', schema]]), RELEASE_STAMP)[2].content;
  assert.ok(page.includes('A `${VAR}` substitution.'), 'one code span');
  assert.ok(!page.includes('``'), 'never double-wrapped');
  assert.deepEqual(unsafeMdx(page), []);
});
