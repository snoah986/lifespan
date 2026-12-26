/** A hook after an early return crashes the whole screen the moment that return is taken, and nothing else notices. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx') && !f.includes('.test.')).map((f) => join('src', f));
const inner = (n: ts.Node): boolean => ts.isFunctionLike(n) || ts.isClassLike(n);
const has = (n: ts.Node, test: (n: ts.Node) => boolean): boolean => test(n) || Boolean(ts.forEachChild(n, (c) => (!inner(c) && has(c, test)) || undefined));
const isHook = (n: ts.Node): boolean => ts.isCallExpression(n) && /^use[A-Z]/.test(ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : n.expression.getText());

export function hooksAfterReturn(name: string, text: string): string[] {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isFunctionLike(n) && 'body' in n && n.body && ts.isBlock(n.body)) {
      let left = false;
      for (const s of n.body.statements) {
        if (left && !inner(s) && has(s, isHook)) found.push(`${name}:${file.getLineAndCharacterOfPosition(s.getStart()).line + 1}`);
        if (!inner(s) && has(s, ts.isReturnStatement)) left = true;
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(file);
  return found;
}

it('no screen calls a hook after it may already have returned', () => {
  expect(hooksAfterReturn('x.tsx', 'function A(){ if (a) return null; const b = useMemo(() => 1, []); return b; }')).toHaveLength(1);
  expect(files.length).toBeGreaterThan(30);
  expect(files.flatMap((f) => hooksAfterReturn(f, readFileSync(f, 'utf8')))).toEqual([]);
});
