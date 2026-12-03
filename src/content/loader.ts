/**
 * Content loader: reads every .yaml / .yml / .json file under a directory and validates it (see parse.ts).
 * Node only (tools, tests, Electron main).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { ContentValidationError, crossCheck, parseContentFile, type ContentError, type LoadedContent } from './parse';
import type { ContentPack } from './schemas';

export * from './parse';

type ParsedDoc = NonNullable<ReturnType<typeof parseContentFile>['parsed']>;

const CONTENT_EXT = /\.(ya?ml|json)$/i;

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else if (CONTENT_EXT.test(name)) out.push(full);
  }
  return out;
}

/** Validate a directory and return all errors without throwing. */
export function validateContentDir(dir: string): { content?: LoadedContent; errors: ContentError[]; fileCount: number } {
  const paths = listFiles(dir);
  const errors: ContentError[] = [];
  const ok: { file: string; pack: ContentPack; parsed?: ParsedDoc }[] = [];
  for (const full of paths) {
    const file = relative(process.cwd(), full).split(sep).join('/');
    const res = parseContentFile(file, readFileSync(full, 'utf8'));
    errors.push(...res.errors);
    if (res.pack) ok.push({ file, pack: res.pack, parsed: res.parsed });
  }
  const cross = crossCheck(ok);
  errors.push(...cross.errors);
  return { content: errors.length === 0 ? cross.content : undefined, errors, fileCount: paths.length };
}

/** Load a content directory. Throws ContentValidationError listing every problem if anything is wrong. */
export function loadContentDir(dir: string): LoadedContent {
  const { content, errors } = validateContentDir(dir);
  if (errors.length > 0 || !content) throw new ContentValidationError(errors);
  return content;
}
