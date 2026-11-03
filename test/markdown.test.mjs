import assert from 'node:assert/strict';
import {test} from 'node:test';

import {
  cellText,
  code,
  createSlugger,
  escapeText,
  helpBlocks,
  markdownBlocks,
  stampBlock,
} from '../scripts/gents-docs/markdown.mjs';
import {RELEASE_STAMP} from './helpers.mjs';

test('escapeText neutralises JSX and expressions but keeps code spans', () => {
  assert.equal(escapeText('use <home>/{work} & `<raw>{x}`'), 'use &lt;home&gt;/&#123;work&#125; &amp; `<raw>{x}`');
});

test('escapeText keeps autolinks as Markdown links', () => {
  assert.equal(escapeText('see <https://gents.xyz/a>'), 'see [https://gents.xyz/a](https://gents.xyz/a)');
});

test('cellText keeps a table row on one line and escapes pipes', () => {
  const cell = cellText('first | line\nsame paragraph\n\nsecond');
  assert.equal(cell, 'first \\| line same paragraph<br /><br />second');
  assert.ok(!cell.includes('\n'));
});

test('code picks a fence longer than any backtick run', () => {
  assert.equal(code('a`b'), '``a`b``');
  assert.equal(code('`x`'), '`` `x` ``');
  assert.equal(code('a|b'), '`a\\|b`');
});

test('slugger hands out unique ids', () => {
  const slug = createSlugger();
  assert.deepEqual([slug('gents service'), slug('Gents Service'), slug('!!')], ['gents-service', 'gents-service-2', 'section']);
});

test('helpBlocks fences indented examples', () => {
  const blocks = helpBlocks('Intro <x>.\n\n    gents a\n    gents b');
  assert.deepEqual(blocks, ['Intro &lt;x&gt;.', '```text\ngents a\ngents b\n```']);
});

test('markdownBlocks keeps fenced code verbatim', () => {
  const blocks = markdownBlocks('A {b}.\n\n```rust\nlet x = {1};\n\n```\nAfter.');
  assert.deepEqual(blocks, ['A &#123;b&#125;.', '```rust\nlet x = {1};\n\n```', 'After.']);
});

test('stampBlock names the tag and links the commit', () => {
  const stamp = stampBlock(RELEASE_STAMP);
  assert.match(stamp, /`v1\.0\.0-rc1` docs bundle/);
  assert.match(stamp, /https:\/\/github\.com\/gents-ai\/gents\/commit\/bd502b00a890dfb5dbb945261807b2113f0ed3ee/);
  assert.match(stampBlock({...RELEASE_STAMP, source: 'fixture'}), /Test fixture/);
});

test('helpBlocks fences the examples under a label line', () => {
  const blocks = helpBlocks('Quick start:\n  gents init\n  gents server\n\nOr without the Codex TUI:\n  gents chat');
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0], 'Quick start:');
  assert.match(blocks[1], /^```[^\n]*\ngents init\ngents server\n```$/);
  assert.equal(blocks[2], 'Or without the Codex TUI:');
  assert.match(blocks[3], /^```[^\n]*\ngents chat\n```$/);
});
