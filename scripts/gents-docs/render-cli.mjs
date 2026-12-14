// Render bundle cli.json (schema 1) into docs/reference/cli/.
//
// One page per top-level command; nested subcommands become sections on that
// page. The root command's page is the CLI overview.

import {
  cellText,
  code,
  createSlugger,
  escapeText,
  fenced,
  frontMatter,
  heading,
  helpBlocks,
  stampBlock,
  table,
} from './markdown.mjs';

// clap adds a `help` subcommand to every command that has subcommands. It says
// nothing the page does not, so it is left out.
const CLAP_HELP_ABOUT = 'Print this message or the help of the given subcommand(s)';

function subcommandsOf(command) {
  return (command.subcommands ?? []).filter(
    (sub) => !(sub.name === 'help' && (sub.about ?? '').startsWith(CLAP_HELP_ABOUT)),
  );
}

/** clap's own `-h, --help` flag repeats on every command; only the overview lists it. */
function isHelpFlag(arg) {
  return arg.id === 'help' && arg.long === 'help';
}

export function pageFile(command) {
  return command.name === 'index' ? 'index-command.md' : `${command.name}.md`;
}

export function validateCli(cli) {
  const problems = [];
  const visit = (command, where) => {
    if (!command || typeof command !== 'object') return problems.push(`${where} is not an object`);
    if (typeof command.name !== 'string' || !command.name) problems.push(`${where}.name is missing`);
    if (!Array.isArray(command.path) || !command.path.length) problems.push(`${where}.path is not a non-empty array`);
    if (!Array.isArray(command.args)) problems.push(`${where}.args is not an array`);
    if (!Array.isArray(command.subcommands)) problems.push(`${where}.subcommands is not an array`);
    const list = (value) => (Array.isArray(value) ? value : []);
    list(command.args).forEach((arg, i) => {
      if (typeof arg?.id !== 'string') problems.push(`${where}.args[${i}].id is missing`);
    });
    list(command.subcommands).forEach((sub, i) => visit(sub, `${where}.subcommands[${i}]`));
  };
  visit(cli, 'cli.json');
  for (const sub of Array.isArray(cli?.subcommands) ? cli.subcommands : []) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(sub?.name ?? '')) {
      problems.push(`top-level command name ${JSON.stringify(sub?.name)} cannot be a file name`);
    }
  }
  if (problems.length) throw new Error(`cli.json does not match the bundle contract:\n- ${problems.join('\n- ')}`);
}

export function argName(arg) {
  const value = arg.value_name || arg.id.toUpperCase();
  if (arg.positional) {
    const name = arg.required ? `<${value}>` : `[${value}]`;
    return code(arg.multiple ? `${name}...` : name);
  }
  const flags = [arg.short && `-${arg.short}`, arg.long && `--${arg.long}`].filter(Boolean);
  let text = flags.length ? flags.join(', ') : arg.id;
  if (arg.value_name) text += ` <${arg.value_name}>${arg.multiple ? '...' : ''}`;
  return code(text);
}

function argDescription(arg) {
  const notes = [];
  if (arg.required && !arg.positional) notes.push('Required.');
  const help = arg.long_help || arg.help;
  if (help) notes.push(cellText(help));
  const values = arg.possible_values ?? [];
  if (values.length) {
    const listed = values.map((value) =>
      value.help ? `${code(value.name)}: ${cellText(value.help)}` : code(value.name),
    );
    notes.push(`Values: ${listed.join('; ')}`);
  }
  if (arg.multiple && !arg.positional && !arg.value_name) notes.push('Can be repeated.');
  if (arg.global) notes.push('Global: also accepted after any subcommand.');
  return notes.join('<br />');
}

function argsTable(args) {
  return table(
    ['Name', 'Description', 'Default', 'Environment'],
    args.map((arg) => [
      argName(arg),
      argDescription(arg),
      (arg.default_values ?? []).map(code).join(', '),
      arg.env ? code(arg.env) : '',
    ]),
  );
}

function globalsAfter(command, inherited) {
  const next = new Set(inherited);
  for (const arg of command.args) if (arg.global) next.add(arg.id);
  return next;
}

/**
 * About, usage, aliases and argument tables for one command. A page's own
 * command gets `##` headings for its tables; nested sections get bold labels
 * so the table of contents lists commands, not repeated "Options" entries.
 */
function commandBody(command, {inheritedGlobals, isRoot, pageLevel, optionsId}) {
  const out = [];
  // clap's long_about is the full doc text and already starts with `about`.
  if (command.long_about) out.push(...helpBlocks(command.long_about));
  else if (command.about) out.push(escapeText(command.about));
  // before_help/after_help arrived after the first bundles; older ones omit them.
  if (command.before_help) out.push(...helpBlocks(command.before_help));
  out.push(fenced(command.usage || [...command.path, '[OPTIONS]'].join(' ')));
  if (command.aliases?.length) out.push(`Aliases: ${command.aliases.map(code).join(', ')}`);

  const own = command.args.filter(
    (arg) => !(arg.global && inheritedGlobals.has(arg.id)) && (isRoot || !isHelpFlag(arg)),
  );
  const label = (text, id) => (pageLevel ? heading(2, text, id) : `**${text}**`);
  const positionals = own.filter((arg) => arg.positional);
  const options = own.filter((arg) => !arg.positional);
  if (positionals.length) out.push(label('Arguments'), argsTable(positionals));
  if (options.length) out.push(label('Options', optionsId), argsTable(options));
  if (command.after_help) out.push(...helpBlocks(command.after_help));
  return out;
}

function commandList(commands, href) {
  return commands
    .map((cmd) => `- [${code(cmd.path.join(' '))}](${href(cmd)})${cmd.about ? `: ${escapeText(cmd.about)}` : ''}`)
    .join('\n');
}

/** Precompute anchor ids for every nested command so lists can link forward. */
function anchorsFor(command) {
  const slug = createSlugger();
  const ids = new Map();
  const walk = (cmd) => {
    for (const sub of subcommandsOf(cmd)) {
      ids.set(sub, slug(sub.path.join(' ')));
      walk(sub);
    }
  };
  walk(command);
  return ids;
}

function subcommandSections(command, {inheritedGlobals, level, ids}) {
  const out = [];
  const globals = globalsAfter(command, inheritedGlobals);
  for (const sub of subcommandsOf(command)) {
    out.push(heading(level, code(sub.path.join(' ')), ids.get(sub)));
    out.push(...commandBody(sub, {inheritedGlobals: globals, isRoot: false, pageLevel: false}));
    const nested = subcommandsOf(sub);
    if (nested.length) out.push('**Subcommands**', commandList(nested, (n) => `#${ids.get(n)}`));
    out.push(...subcommandSections(sub, {inheritedGlobals: globals, level: Math.min(level + 1, 6), ids}));
  }
  return out;
}

function commandPage(command, root, stamp, position) {
  const ids = anchorsFor(command);
  const rootGlobals = globalsAfter(root, new Set());
  const nested = subcommandsOf(command);
  const parts = [
    frontMatter({
      title: command.path.join(' '),
      sidebar_label: command.name,
      sidebar_position: position,
      description: command.about ?? undefined,
      custom_edit_url: null,
    }),
    stampBlock(stamp),
    ...commandBody(command, {inheritedGlobals: rootGlobals, isRoot: false, pageLevel: true}),
  ];
  if (rootGlobals.size) parts.push('The [global options](./index.md#options) also apply.');
  if (nested.length) {
    parts.push(heading(2, 'Subcommands'), commandList(nested, (n) => `#${ids.get(n)}`));
    parts.push(...subcommandSections(command, {inheritedGlobals: rootGlobals, level: 2, ids}));
  }
  return parts.join('\n\n') + '\n';
}

function overviewPage(root, stamp) {
  const commands = subcommandsOf(root);
  const parts = [
    frontMatter({
      title: `${root.name} CLI`,
      sidebar_label: 'Overview',
      sidebar_position: 0,
      description: root.about ?? undefined,
      custom_edit_url: null,
    }),
    stampBlock(stamp),
  ];
  if (root.version) parts.push(`Version: ${code(`${root.name} ${root.version}`)}`);
  parts.push(...commandBody(root, {inheritedGlobals: new Set(), isRoot: true, pageLevel: true, optionsId: 'options'}));
  if (commands.length) {
    parts.push(
      heading(2, 'Commands'),
      table(
        ['Command', 'Description'],
        commands.map((cmd) => [`[${code(cmd.path.join(' '))}](./${pageFile(cmd)})`, cellText(cmd.about)]),
      ),
    );
  }
  return parts.join('\n\n') + '\n';
}

/** @returns {{path: string, content: string}[]} paths relative to docs/reference/cli */
export function renderCli(cli, stamp) {
  validateCli(cli);
  const files = [
    {
      path: '_category_.json',
      content:
        JSON.stringify({label: 'CLI', position: 1, link: {type: 'doc', id: 'reference/cli/index'}}, null, 2) + '\n',
    },
    {path: 'index.md', content: overviewPage(cli, stamp)},
  ];
  subcommandsOf(cli).forEach((command, i) => {
    files.push({path: pageFile(command), content: commandPage(command, cli, stamp, i + 1)});
  });
  return files;
}
