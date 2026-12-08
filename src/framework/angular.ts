import { posix } from "node:path";
import type { NodePath } from "@babel/traverse";
import type { Class, ObjectExpression } from "@babel/types";
import type { NeededPlugins } from "@pal-lang/sdk";
import type { ComponentReader, ComponentReference, FileScan, NativeComponent } from "@pal-lang/sdk/lang";
import type { RegionReader, TemplateRegion } from "@pal-lang/sdk/tpl-engine";
import { babel } from "./babel.js";

/** The template engine that reads a component's template: this package's other plugin, reached through `needs`. */
const ENGINE = "tpl-engine/angular";

/**
 * A component's template as a region for the engine: an inline `template` is the literal's value, written in the
 * component's file from `start` (with `written` when the literal's escapes make it read otherwise); a `templateUrl` is
 * the whole of its own file.
 */
function templateFor(path: string, source: string, metadata: ObjectExpression, read: ComponentReader): TemplateRegion | null {
  const candidates = [];
  for (const property of metadata.properties) {
    // A computed key or spread could supply or replace the template.
    if (property.type === "SpreadElement" || property.computed) return null;
    const key = property.key.type === "Identifier" ? property.key.name : property.key.type === "StringLiteral" ? property.key.value : null;
    if (key === "interpolation") return null;
    if (key === "template" || key === "templateUrl") candidates.push({ key, property });
  }
  const candidate = candidates[0];
  if (candidates.length !== 1 || candidate?.property.type !== "ObjectProperty") return null;
  const { value } = candidate.property;
  if (candidate.key === "templateUrl") {
    if (value.type !== "StringLiteral" || !/^[^:\\\0]+\.html$/.test(value.value) || posix.isAbsolute(value.value)) return null;
    const file = posix.join(posix.dirname(path), value.value);
    const text = read(file);
    return text === null ? null : { text, path: file };
  }
  if ((value.type !== "StringLiteral" && (value.type !== "TemplateLiteral" || value.expressions.length)) ||
    value.start == null || value.end == null) return null;
  const text = value.type === "StringLiteral" ? value.value : value.quasis[0]?.value.cooked;
  if (text == null) return null;
  const start = value.start + 1;
  const raw = source.slice(start, value.end - 1);
  if (raw === text) return { text, path, file: source, start };
  const written = literalOffsets(raw);
  return written.length === text.length ? { text, path, file: source, start, written } : null;
}

/** Map a Babel-cooked literal back to raw JS source offsets. */
function literalOffsets(raw: string): number[] {
  const offsets: number[] = [];
  const escape = /\\(?:\r\n|[\r\n\u2028\u2029]|u\{([\da-fA-F]+)\}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|[\s\S])|\r\n/g;
  let cursor = 0;
  for (const match of raw.matchAll(escape)) {
    while (cursor < match.index) offsets.push(cursor++);
    const [sequence, codePoint] = match;
    if (!/^\\[\r\n\u2028\u2029]/.test(sequence)) {
      offsets.push(cursor);
      if (codePoint && Number.parseInt(codePoint, 16) > 0xffff) offsets.push(cursor);
    }
    cursor += sequence.length;
  }
  while (cursor < raw.length) offsets.push(cursor++);
  return offsets;
}

function componentMetadata(path: NodePath<Class>): ObjectExpression | null {
  for (const decorator of path.node.decorators ?? []) {
    const expr = decorator.expression;
    if (expr.type !== "CallExpression" || expr.arguments.length !== 1 || expr.arguments[0]?.type !== "ObjectExpression") continue;
    const { callee } = expr;
    const namespace = callee.type === "MemberExpression" && !callee.computed && callee.object.type === "Identifier" &&
      callee.property.type === "Identifier" && callee.property.name === "Component" ? callee.object.name : null;
    const name = callee.type === "Identifier" ? callee.name : namespace;
    if (!name) continue;
    const imported = path.scope.getBinding(name)?.path;
    if (!imported?.parentPath?.isImportDeclaration() || imported.parentPath.node.source.value !== "@angular/core" ||
      imported.parentPath.node.importKind === "type") continue;
    if (namespace) {
      if (imported.isImportNamespaceSpecifier()) return expr.arguments[0];
      continue;
    }
    if (imported.isImportSpecifier() && imported.node.importKind !== "type" &&
      imported.node.imported.type === "Identifier" && imported.node.imported.name === "Component") return expr.arguments[0];
  }
  return null;
}

/**
 * The uses the engine reads in a template that name a member of the class, each once, in the order of their places: in
 * the component's file, or in the template's own file (`file`).
 */
function templateReferences(template: TemplateRegion, sourcePath: string, members: Map<string, string>, engine: RegionReader): ComponentReference[] {
  const references = new Map<string, ComponentReference>();
  for (const { name, label, kind, position } of engine.read(template)) {
    const symbol = members.get(name);
    if (!symbol) continue;
    references.set(`${position.line}:${position.col}:${symbol}`, {
      ...(template.path === sourcePath ? {} : { file: template.path }),
      binding: { name, position, label, kind: kind ?? "event" },
      target: { symbol },
    });
  }
  return [...references.values()].sort((a, b) => a.binding.position.line - b.binding.position.line || a.binding.position.col - b.binding.position.col);
}

function classMembers(node: Class, scan: FileScan): Map<string, string> {
  const name = node.id;
  if (!name?.loc) return new Map();
  const start = name.loc.start;
  const at = { line: start.line, col: start.column + 1 };
  const compare = (a: typeof at, b: typeof at) => a.line - b.line || a.col - b.col;
  const owners = scan.symbols.filter(({ kind, name: candidate, range }) => kind === "class" && candidate === name.name &&
    compare(range.start, at) <= 0 && compare(at, range.end) < 0);
  const owner = owners.length === 1 ? owners[0] : undefined;
  if (!owner) return new Map();
  const instanceNames = new Set(node.body.body.flatMap((member) =>
    "computed" in member && !member.static && !member.computed && member.key.type === "Identifier" ? [member.key.name] : []));
  const symbols = scan.symbols.filter(({ parent, name }) => parent === owner.id && instanceNames.has(name));
  return new Map(symbols.filter((symbol) => symbols.filter(({ name }) => name === symbol.name).length === 1)
    .map(({ name, id }) => [name, id]));
}

/**
 * The reader of Angular components: which class, which template (inline or `templateUrl`), and which of the class's
 * members the template's uses name. The template itself is read by the engine it needs (`tpl-engine/angular`); without
 * it no template is read (`pal-cli` says what it lacks).
 */
export const angular: NativeComponent = {
  guide: "Angular: `refs` can locate class-member references in literal `@Component` templates and\nsame-source `templateUrl` HTML.\nRead by the Angular framework plugin, preinstalled. More: pal-cli docs framework/angular",
  matches: (path, text) => /\.[jt]s$/.test(path) && text.includes("@angular/core") && text.includes("template"),
  references(path, text, scan, read, needed?: NeededPlugins) {
    const engine = needed?.regionReader(ENGINE) ?? null;
    if (engine === null) return [];
    const { parse, traverse } = babel();
    let ast;
    try {
      ast = parse(text, { sourceType: "module", plugins: ["decorators-legacy", "typescript"] });
    } catch {
      return [];
    }
    const references: ComponentReference[] = [];
    traverse(ast, {
      Class(classPath) {
        const metadata = componentMetadata(classPath);
        if (!metadata) return;
        const template = templateFor(path, text, metadata, read);
        if (!template) return;
        const members = classMembers(classPath.node, scan);
        if (members.size) references.push(...templateReferences(template, path, members, engine));
      },
    });
    return references;
  },
};
