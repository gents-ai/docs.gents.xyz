// MDX-safe Markdown building blocks for generated reference pages.
//
// Docusaurus parses .md files as MDX, so text taken from the bundle must not
// open JSX (`<`) or expressions (`{`). Prose is escaped with character
// references outside code spans; code spans and fenced blocks stay literal.

const ENTITIES = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '{': '&#123;', '}': '&#125;'};

function escapePlain(text) {
  // Autolinks (<https://…>) would otherwise read as JSX; keep them as links.
  const linked = text.replace(/<(https?:\/\/[^\s<>{}]+)>/g, (_, url) => `\u0000${url}\u0001`);
  return linked
    .replace(/[&<>{}]/g, (ch) => ENTITIES[ch])
    .replace(/\u0000([^\u0001]*)\u0001/g, (_, url) => `[${url}](${url})`);
}

/** Escape prose for MDX, leaving `code spans` intact. */
export function escapeText(text) {
  if (text == null) return '';
  const parts = String(text).split(/(`+[^`]*?`+)/);
  return parts
    .map((part, i) => (i % 2 === 1 && /^(`+)[^`]*\1$/.test(part) ? part : escapePlain(part)))
    .join('');
}

/** Escape prose for a single table cell: no raw newlines, no bare pipes. */
export function cellText(text) {
  if (text == null) return '';
  const lines = String(text)
    .split('\n')
    .filter((line) => !/^\s*```/.test(line))
    .map((line) => line.trim());
  const paragraphs = [];
  let current = [];
  for (const line of lines) {
    if (line === '') {
      if (current.length) paragraphs.push(current.join(' '));
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length) paragraphs.push(current.join(' '));
  return paragraphs.map((p) => pipes(escapeText(p))).join('<br /><br />');
}

/** Escape pipes so a value cannot split a table row. */
export function pipes(text) {
  return text.replace(/\|/g, '\\|');
}

/** An inline code span that survives backticks and pipes in its content. */
export function code(value) {
  const text = String(value).replace(/\n/g, ' ');
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return pipes(`${fence}${pad}${text}${pad}${fence}`);
}

/** A fenced code block whose fence is longer than any backtick run inside. */
export function fenced(text, lang = 'text') {
  const longest = Math.max(2, ...(String(text).match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${lang}\n${text}\n${fence}`;
}

/**
 * Render terminal-oriented help text (clap `long_about`) as Markdown blocks.
 * Indented blocks become fenced text so examples keep their layout.
 */
export function helpBlocks(text) {
  if (!text) return [];
  // clap help puts a label line directly above its indented examples
  // ("Examples:\n  gents init"), so each run of indented lines is its own fence.
  const out = [];
  for (const block of String(text).split(/\n\s*\n/)) {
    let prose = [];
    let example = [];
    const flushProse = () => {
      if (prose.length) out.push(prose.map((line) => escapeText(line.trim())).join('\n'));
      prose = [];
    };
    const flushExample = () => {
      if (example.length) {
        const indent = Math.min(...example.map((l) => l.match(/^\s*/)[0].length));
        out.push(fenced(example.map((l) => l.slice(indent).replace(/\s+$/, '')).join('\n')));
      }
      example = [];
    };
    for (const line of block.split('\n')) {
      if (line.trim() === '') continue;
      if (/^\s{2,}\S/.test(line)) {
        flushProse();
        example.push(line);
      } else {
        flushExample();
        prose.push(line);
      }
    }
    flushProse();
    flushExample();
  }
  return out;
}

/**
 * Render doc-comment Markdown (schemars `description`) as blocks: fenced code
 * stays verbatim, everything else is escaped paragraph by paragraph.
 */
export function markdownBlocks(text) {
  if (!text) return [];
  const blocks = [];
  let prose = [];
  let fence = null;
  const flushProse = () => {
    const joined = prose.join('\n');
    prose = [];
    for (const p of joined.split(/\n\s*\n/)) if (p.trim()) blocks.push(escapeText(p.trim()));
  };
  for (const line of String(text).split('\n')) {
    const open = /^\s*(`{3,}|~{3,})\s*(\S*)/.exec(line);
    if (fence) {
      if (open && open[1][0] === fence.marker[0] && open[1].length >= fence.marker.length && !open[2]) {
        blocks.push(fenced(fence.lines.join('\n'), fence.lang || 'text'));
        fence = null;
      } else fence.lines.push(line);
    } else if (open) {
      flushProse();
      fence = {marker: open[1], lang: open[2], lines: []};
    } else prose.push(line);
  }
  if (fence) blocks.push(fenced(fence.lines.join('\n'), fence.lang || 'text'));
  flushProse();
  return blocks;
}

export function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |`;
  const rule = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((row) => `| ${row.map((cell) => cell || '').join(' | ')} |`);
  return [head, rule, ...body].join('\n');
}

/** A heading with an explicit anchor id (Docusaurus MDX comment syntax). */
export function heading(level, text, id) {
  const hashes = '#'.repeat(Math.min(Math.max(level, 1), 6));
  return id ? `${hashes} ${text} {/* #${id} */}` : `${hashes} ${text}`;
}

/** Hands out unique, URL-safe anchor ids within one page. */
export function createSlugger() {
  const seen = new Map();
  return (text) => {
    const base =
      String(text)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'section';
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  };
}

export function frontMatter(fields) {
  const lines = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}: ${value === null ? 'null' : JSON.stringify(value)}`);
  return `---\n${lines.join('\n')}\n---`;
}

/** The provenance note at the top of every generated page. */
export function stampBlock(stamp) {
  if (stamp.source === 'fixture') {
    return [
      ':::warning[Test fixture]',
      '',
      `Rendered from the test fixture in this repository (${code(stamp.tag)}), not from a gents release.`,
      '',
      ':::',
    ].join('\n');
  }
  const commit = /^[0-9a-f]{7,40}$/.test(stamp.commit ?? '')
    ? `[${code(stamp.commit.slice(0, 12))}](https://github.com/gents-ai/gents/commit/${stamp.commit})`
    : code(stamp.commit ?? 'unknown');
  return [
    ':::info[Generated reference]',
    '',
    `Generated from the gents ${code(stamp.tag)} docs bundle (commit ${commit}). Changes belong in the gents source; this page is regenerated for each release.`,
    '',
    ':::',
  ].join('\n');
}
