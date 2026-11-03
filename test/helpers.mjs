import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'gents-docs');

export async function fixtureJson(relative) {
  return JSON.parse(await readFile(path.join(FIXTURE, relative), 'utf8'));
}

export const RELEASE_STAMP = {
  source: 'release',
  pin: 'v1.0.0-rc1',
  tag: 'v1.0.0-rc1',
  version: '1.0.0-rc1',
  commit: 'bd502b00a890dfb5dbb945261807b2113f0ed3ee',
};

/** Every in-page link target (`](#id)`) that has no explicit heading id on the page. */
export function danglingAnchors(markdown) {
  const ids = new Set([...markdown.matchAll(/\{\/\* #([^ ]+) \*\/\}/g)].map((m) => m[1]));
  return [...markdown.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]).filter((id) => !ids.has(id));
}

/** Lines that would open JSX or an expression in MDX outside code. */
export function unsafeMdx(markdown) {
  const problems = [];
  let fence = null;
  for (const line of markdown.split('\n')) {
    const open = /^(`{3,})/.exec(line);
    if (fence) {
      if (open && open[1].length >= fence.length) fence = null;
      continue;
    }
    if (open) {
      fence = open[1];
      continue;
    }
    const prose = line
      .replace(/(`+)(?:(?!\1).)*?\1/g, '')
      .replace(/\{\/\* #[^ ]+ \*\/\}/g, '')
      .replace(/<br \/>/g, '');
    if (/[<{}]/.test(prose)) problems.push(line);
  }
  return problems;
}
