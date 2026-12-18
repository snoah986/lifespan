import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Windows (the target platform) can't tell `Feed.tsx` from `feed.ts` once the extension is dropped in an import. */
function clashes(dir: string): string[] {
  const names = readdirSync(dir);
  const seen = new Map<string, string>();
  const out: string[] = [];
  for (const name of names) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      out.push(...clashes(path));
      continue;
    }
    const key = name.replace(/\.(test\.)?(ts|tsx)$/, '').toLowerCase() + (name.includes('.test.') ? '.test' : '');
    const prior = seen.get(key);
    if (prior && prior !== name) out.push(`${join(dir, prior)} ↔ ${name}`);
    seen.set(key, name);
  }
  return out;
}

describe('source file names', () => {
  it('never differ only by letter case', () => {
    expect(clashes(join(__dirname))).toEqual([]);
  });
});
