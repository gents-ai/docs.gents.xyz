// Render bundle config schemas (schema 1) into docs/reference/config/.
//
// Each config/<id>.schema.json is a JSON Schema from schemars 1.x: `$defs`
// with `$ref`, `anyOf` with `null` for options, `oneOf`/`enum`/`const` for
// enums, `description` from doc comments. One page per schema: the root
// fields, then a section per referenced type.

import {
  cellText,
  code,
  createSlugger,
  escapeText,
  frontMatter,
  heading,
  markdownBlocks,
  stampBlock,
  table,
} from './markdown.mjs';

const ID = /^[a-z0-9][a-z0-9_-]*$/i;

export function validateConfigIndex(index) {
  if (!Array.isArray(index)) throw new Error('config/index.json must be an array');
  const seen = new Set();
  for (const [i, entry] of index.entries()) {
    const where = `config/index.json[${i}]`;
    if (!ID.test(entry?.id ?? '')) throw new Error(`${where}.id ${JSON.stringify(entry?.id)} is not a safe page id`);
    if (entry.id === 'index') throw new Error(`${where}.id "index" collides with the overview page`);
    if (seen.has(entry.id)) throw new Error(`${where}.id ${entry.id} is duplicated`);
    seen.add(entry.id);
    if (typeof entry.title !== 'string' || !entry.title) throw new Error(`${where}.title is missing`);
    if (entry.schema !== `config/${entry.id}.schema.json`) {
      throw new Error(`${where}.schema must be "config/${entry.id}.schema.json", got ${JSON.stringify(entry.schema)}`);
    }
  }
}

function defsOf(schema) {
  return {...(schema.definitions ?? {}), ...(schema.$defs ?? {})};
}

function refName(ref) {
  const match = /^#\/(?:\$defs|definitions)\/(.+)$/.exec(ref);
  if (!match) return null;
  return decodeURIComponent(match[1]).replace(/~1/g, '/').replace(/~0/g, '~');
}

const isNull = (s) => s && typeof s === 'object' && (s.type === 'null' || (s.const === null && !s.type));

/** JSON Schema allows `true` and `false` as whole schemas; schemars emits `true` for free-form values. */
const isSchemaObject = (s) => s !== null && typeof s === 'object';

const NOTES = 'x-gents-notes';
const SUBSTITUTION_NOTE = 'Also accepts ${VAR} or ${VAR:-default}, substituted when the pack loads.';

/** An anyOf member that only admits a `${...}` substitution string (bundles without x-gents-note). */
function isSubstitution(member) {
  return (
    isSchemaObject(member) &&
    member.type === 'string' &&
    typeof member.pattern === 'string' &&
    member.pattern.includes('\\$\\{') &&
    Object.keys(member).every((key) => ['type', 'pattern', 'description'].includes(key))
  );
}

/** Note text with its ${VAR} examples as code, so MDX shows them literally. */
const noteText = (note, escape) => escape(note.replace(/\$\{[^}]*\}/g, (example) => `\`${example}\``));

/** A helper member the exporter adds beside the canonical values, and the note it carries. */
function helperNote(member) {
  if (isSchemaObject(member) && typeof member['x-gents-note'] === 'string') return member['x-gents-note'];
  return isSubstitution(member) ? SUBSTITUTION_NOTE : null;
}

/**
 * Authored schemas add helper members beside a field's canonical values (a
 * `${VAR}` substitution, trimmed or blank spellings). Readers need the values
 * plus one sentence per helper, so each helper folds into a note on its owner.
 */
export function foldSubstitutions(node) {
  if (Array.isArray(node)) return node.map(foldSubstitutions);
  if (!isSchemaObject(node)) return node;
  const out = {};
  for (const [key, value] of Object.entries(node)) out[key] = foldSubstitutions(value);
  for (const key of ['anyOf', 'oneOf']) {
    const members = out[key];
    if (!Array.isArray(members) || !members.some(helperNote)) continue;
    const notes = [...new Set(members.map(helperNote).filter(Boolean))];
    const rest = members.filter((member) => !helperNote(member));
    delete out[key];
    if (rest.length === 1 && isSchemaObject(rest[0])) {
      return {...rest[0], ...out, [NOTES]: [...(rest[0][NOTES] ?? []), ...notes]};
    }
    return {...out, [key]: rest, [NOTES]: notes};
  }
  return out;
}

function nonNull(members) {
  return members.filter((m) => !isNull(m));
}

/** Enum values as [{value, description}] when the schema is a closed set of literals. */
function enumValues(schema) {
  if (!schema || typeof schema !== 'object') return null;
  if (Array.isArray(schema.enum)) return schema.enum.filter((v) => v !== null).map((value) => ({value}));
  if ('const' in schema) return [{value: schema.const, description: schema.description}];
  const members = schema.oneOf ?? schema.anyOf;
  if (!Array.isArray(members)) return null;
  const values = [];
  for (const member of nonNull(members)) {
    if (isSchemaObject(member) && 'const' in member) values.push({value: member.const, description: member.description});
    else if (Array.isArray(member?.enum)) {
      for (const value of member.enum) values.push({value, description: member.description});
    } else return null;
  }
  return values.length ? values : null;
}

function nullable(schema) {
  if (!schema || typeof schema !== 'object') return false;
  if (Array.isArray(schema.type) && schema.type.includes('null')) return true;
  const members = schema.anyOf ?? schema.oneOf;
  return Array.isArray(members) && members.some(isNull);
}

/** What a oneOf member is called: its tag value(s), its single key, or its title. */
function variantLabel(member, i) {
  const props = member.properties ?? {};
  const required = member.required ?? [];
  for (const [key, prop] of Object.entries(props)) {
    if (isSchemaObject(prop) && 'const' in prop && required.includes(key)) return `${key}: ${JSON.stringify(prop.const)}`;
  }
  // A variant chosen by a field with several accepted values, e.g. kind "create" | "write".
  for (const [key, prop] of Object.entries(props)) {
    const values = enumValues(prop);
    if (!values) continue;
    const listed = values.map(({value}) => JSON.stringify(value)).join(' | ');
    const optional = !required.includes(key) || nullable(prop) ? ' (or omitted)' : '';
    return `${key}: ${listed}${optional}`;
  }
  const keys = Object.keys(props);
  if (keys.length === 1 && required.includes(keys[0])) return keys[0];
  return member.title ?? `variant ${i + 1}`;
}

class Page {
  constructor(root) {
    this.defs = defsOf(root);
    this.slug = createSlugger();
    this.anchors = new Map(); // type name -> anchor id
    this.queue = []; // [{name, schema}]
    this.inline = new Map(); // schema object -> pseudo type name
  }

  /** Link to a named type, scheduling its section. */
  link(name, schema) {
    if (!this.anchors.has(name)) {
      this.anchors.set(name, this.slug(`type ${name}`));
      this.queue.push({name, schema});
    }
    return `[${code(name)}](#${this.anchors.get(name)})`;
  }

  /** Give an anonymous object schema its own section, named by where it sits. */
  inlineType(schema, where) {
    if (!this.inline.has(schema)) {
      let name = where;
      for (let n = 2; this.anchors.has(name); n++) name = `${where} (${n})`;
      this.inline.set(schema, name);
    }
    return this.link(this.inline.get(schema), schema);
  }

  /** A short type expression for a table cell. */
  type(schema, where) {
    if (schema === true || schema === undefined || schema === null) return 'any';
    if (schema === false) return 'never';
    if (schema.$ref) {
      if (schema.$ref === '#') return 'the whole document (recursive)';
      const name = refName(schema.$ref);
      if (name && this.defs[name] !== undefined) return this.link(name, this.defs[name]);
      return code(schema.$ref);
    }
    if ('const' in schema) return code(JSON.stringify(schema.const));
    const members = schema.anyOf ?? schema.oneOf;
    if (Array.isArray(members)) {
      const values = enumValues(schema);
      if (values) return this.literalType(values) + (nullable(schema) ? ' or null' : '');
      const rest = nonNull(members);
      const objects = rest.filter((m) => m && !m.$ref && (m.properties || m.type === 'object'));
      if (objects.length && rest.length > 1) return this.inlineType(schema, where);
      const text = rest.map((m, i) => this.type(m, `${where} (${i + 1})`)).join(' or ');
      return text + (rest.length < members.length ? ' or null' : '');
    }
    if (Array.isArray(schema.allOf)) {
      return schema.allOf.map((m, i) => this.type(m, `${where} (${i + 1})`)).join(' and ');
    }
    if (Array.isArray(schema.enum)) return this.literalType(enumValues(schema)) + (nullable(schema) ? ' or null' : '');
    const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
    const concrete = types.filter((t) => t !== 'null');
    const suffix = types.includes('null') ? ' or null' : '';
    if (!concrete.length && schema.properties) return this.inlineType(schema, where);
    if (!concrete.length) return 'any' + suffix;
    return concrete.map((t) => this.typeName(t, schema, where)).join(' or ') + suffix;
  }

  literalType(values) {
    const kinds = [...new Set(values.map(({value}) => (value === null ? 'null' : typeof value)))];
    return kinds.map((k) => (k === 'number' ? 'number' : k === 'boolean' ? 'boolean' : 'string')).join(' or ');
  }

  typeName(type, schema, where) {
    if (type === 'array') {
      if (Array.isArray(schema.prefixItems)) {
        return `tuple of ${schema.prefixItems.map((m, i) => this.type(m, `${where}[${i}]`)).join(', ')}`;
      }
      return `array of ${this.type(schema.items, `${where}[]`)}`;
    }
    if (type === 'object') {
      if (schema.properties && Object.keys(schema.properties).length) return this.inlineType(schema, where);
      if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        return `map of string to ${this.type(schema.additionalProperties, `${where}.*`)}`;
      }
      return 'object';
    }
    return schema.format ? `${type} (${escapeText(schema.format)})` : type;
  }

  constraints(schema) {
    const out = [];
    const unsigned = /^uint/.test(schema.format ?? '');
    if (schema.minimum !== undefined && !(unsigned && schema.minimum === 0)) out.push(`minimum ${schema.minimum}`);
    if (schema.exclusiveMinimum !== undefined) out.push(`greater than ${schema.exclusiveMinimum}`);
    if (schema.maximum !== undefined) out.push(`maximum ${schema.maximum}`);
    if (schema.exclusiveMaximum !== undefined) out.push(`less than ${schema.exclusiveMaximum}`);
    const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
    if (schema.minLength !== undefined) out.push(`at least ${count(schema.minLength, 'character')}`);
    if (schema.maxLength !== undefined) out.push(`at most ${count(schema.maxLength, 'character')}`);
    if (schema.minItems !== undefined) out.push(`at least ${count(schema.minItems, 'item')}`);
    if (schema.maxItems !== undefined) out.push(`at most ${count(schema.maxItems, 'item')}`);
    if (schema.pattern !== undefined) out.push(`matches ${code(schema.pattern)}`);
    return out.length ? `Constraints: ${out.join(', ')}.` : '';
  }

  fieldDescription(schema) {
    if (!schema || typeof schema !== 'object') return '';
    const notes = [];
    if (schema.deprecated) notes.push('**Deprecated.**');
    if (schema.title) notes.push(`${cellText(schema.title)}.`);
    if (schema.description) notes.push(cellText(schema.description));
    // A const is already its type; a $ref's values live in the type's section.
    if (!schema.$ref && !('const' in schema)) {
      const values = enumValues(schema);
      if (values) {
        const listed = values.map(({value, description}) =>
          description ? `${code(JSON.stringify(value))}: ${cellText(description)}` : code(JSON.stringify(value)),
        );
        notes.push(`Values: ${listed.join('; ')}`);
      }
    }
    const limits = this.constraints(schema);
    if (limits) notes.push(limits);
    for (const note of schema[NOTES] ?? []) notes.push(noteText(note, cellText));
    // A variant's own discriminator fields carry the notes a reader needs to pick it.
    if (Array.isArray(schema.allOf) && schema.properties) {
      for (const [key, prop] of Object.entries(schema.properties)) {
        for (const note of (isSchemaObject(prop) && prop[NOTES]) || []) notes.push(`${code(key)}: ${noteText(note, cellText)}`);
      }
    }
    return notes.join('<br />');
  }

  fieldsTable(schema, where) {
    const required = new Set(schema.required ?? []);
    const rows = Object.entries(schema.properties ?? {}).map(([key, prop]) => [
      code(key),
      this.type(prop, `${where}.${key}`),
      required.has(key) ? 'yes' : 'no',
      prop && typeof prop === 'object' && 'default' in prop ? code(JSON.stringify(prop.default)) : '',
      this.fieldDescription(prop),
    ]);
    return table(['Field', 'Type', 'Required', 'Default', 'Description'], rows);
  }

  /** Blocks describing one schema: its fields, values, or variants. */
  describe(schema, where) {
    const out = [];
    if (!schema || typeof schema !== 'object') {
      out.push(`Type: ${this.type(schema, where)}`);
      return out;
    }
    const values = enumValues(schema);
    if (values) {
      out.push(
        table(
          ['Value', 'Description'],
          values.map(({value, description}) => [code(JSON.stringify(value)), cellText(description)]),
        ),
      );
      if (nullable(schema)) out.push('May also be `null`.');
      for (const note of schema[NOTES] ?? []) out.push(noteText(note, escapeText));
      return out;
    }
    if (schema.properties && Object.keys(schema.properties).length) {
      out.push(this.fieldsTable(schema, where));
      if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        out.push(`Other keys: ${this.type(schema.additionalProperties, `${where}.*`)}.`);
      } else if (schema.additionalProperties === false) {
        out.push('No other keys are allowed.');
      }
    }
    const members = schema.oneOf ?? schema.anyOf;
    if (Array.isArray(members)) {
      const rest = nonNull(members);
      out.push(
        `One of${rest.length < members.length ? ' (or `null`)' : ''}:`,
        table(
          ['Variant', 'Type', 'Description'],
          rest.map((member, i) => {
            const label = member && typeof member === 'object' ? variantLabel(member, i) : `variant ${i + 1}`;
            return [code(label), this.type(member, `${where} (${label})`), this.fieldDescription(member)];
          }),
        ),
      );
    }
    if (!out.length) out.push(`Type: ${this.type(schema, where)}`);
    return out;
  }
}

export function renderConfigPage(entry, schema, stamp, position) {
  const page = new Page(schema);
  const parts = [
    frontMatter({
      title: entry.title,
      sidebar_position: position,
      description: entry.description ?? undefined,
      custom_edit_url: null,
    }),
    stampBlock(stamp),
    ...markdownBlocks(entry.description),
  ];
  if (schema.description && schema.description.trim() !== (entry.description ?? '').trim()) {
    parts.push(...markdownBlocks(schema.description));
  }
  parts.push(heading(2, 'Fields', 'fields'), ...page.describe(schema, schema.title ?? entry.id));

  const sections = [];
  const drain = () => {
    while (page.queue.length) {
      const {name, schema: def} = page.queue.shift();
      sections.push(heading(3, code(name), page.anchors.get(name)));
      if (def && typeof def === 'object') {
        if (def.title && def.title !== name) sections.push(escapeText(def.title));
        sections.push(...markdownBlocks(def.description));
      }
      sections.push(...page.describe(def, name));
    }
  };
  drain();
  // Definitions reached only through keywords this renderer does not follow
  // (if/then, not, ...) are still documented.
  for (const name of Object.keys(page.defs)) {
    if (!page.anchors.has(name)) {
      page.link(name, page.defs[name]);
      drain();
    }
  }
  if (sections.length) parts.push(heading(2, 'Types', 'types'), ...sections);
  return parts.join('\n\n') + '\n';
}

function overviewPage(index, stamp) {
  return [
    frontMatter({title: 'Configuration', sidebar_label: 'Overview', sidebar_position: 0, custom_edit_url: null}),
    stampBlock(stamp),
    'Configuration schemas exported from gents. Each page lists the fields, their types, defaults and allowed values. String fields marked as such also accept a `${VAR}` or `${VAR:-default}` substitution, resolved from the environment when the pack loads.',
    table(
      ['Schema', 'Description'],
      index.map((entry) => [`[${escapeText(entry.title)}](./${entry.id}.md)`, cellText(entry.description)]),
    ),
  ].join('\n\n') + '\n';
}

/** @returns {{path: string, content: string}[]} paths relative to docs/reference/config */
export function renderConfig(index, schemas, stamp) {
  validateConfigIndex(index);
  const files = [
    {
      path: '_category_.json',
      content:
        JSON.stringify({label: 'Configuration', position: 2, link: {type: 'doc', id: 'reference/config/index'}}, null, 2) +
        '\n',
    },
    {path: 'index.md', content: overviewPage(index, stamp)},
  ];
  index.forEach((entry, i) => {
    const schema = schemas.get(entry.id);
    if (!schema || typeof schema !== 'object') throw new Error(`${entry.schema} is missing or not a JSON object`);
    files.push({path: `${entry.id}.md`, content: renderConfigPage(entry, foldSubstitutions(schema), stamp, i + 1)});
  });
  return files;
}
