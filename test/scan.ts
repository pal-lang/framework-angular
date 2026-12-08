import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildMapping, loadWorkspace } from "@pal-lang/cli";
import type { ComponentReference, FileScan } from "@pal-lang/sdk/lang";

/**
 * A file scanned as pal-cli scans it (the preinstalled TypeScript plugin, in a one-source project whose code is under
 * `src/`), and the references its component readers find in it, as pal-cli runs them: this package's framework reader
 * with the template engine it needs, and the other preinstalled frameworks' readers (none of which reads an Angular
 * component). A reader reads the file itself or one of `files` (by their paths under `src/`).
 */
export async function read(path: string, text: string, files: Readonly<Record<string, string>> = {}): Promise<{ scan: FileScan; refs: ComponentReference[] }> {
  const root = mkdtempSync(join(tmpdir(), "pal-component-"));
  try {
    mkdirSync(join(root, "pal"));
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "pal.toml"), '[[sources]]\nalias = "web"\npal = "pal"\npath = "src"\nlanguages = ["typescript"]\n');
    writeFileSync(join(root, "src", path), text);
    const full = `src/${path}`;
    const mapping = buildMapping(await loadWorkspace(root, { home: root }));
    const scan = mapping.catalog.get(full)?.scan;
    if (!scan) throw new Error(`${full} was not scanned`);
    const other = (file: string) => (file.startsWith("src/") ? files[file.slice(4)] ?? null : null);
    const adapter = mapping.index.adapterFor(full);
    return { scan, refs: [...adapter?.componentReferences?.(full, scan, (file) => (file === full ? text : other(file))) ?? []] };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
