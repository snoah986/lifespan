/**
 * Content packs, bundled into the renderer at build time (every .yaml / .yml / .json under content/), then parsed and
 * validated exactly as `npm run validate:content` does. A broken pack fails loudly on start-up.
 */
import './zodConfig';
import { loadContentTexts, type LoadedContent } from '../content/parse';

const raw = import.meta.glob('../../content/**/*.{yaml,yml,json}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

let cached: LoadedContent | undefined;

export function gameContent(): LoadedContent {
  cached ??= loadContentTexts(Object.entries(raw).map(([path, text]) => ({ file: path.replace(/^(\.\.\/)+/, ''), text })));
  return cached;
}
