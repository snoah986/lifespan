/**
 * Whole-life tests are synchronous and heavy. Several in a row can hold a worker past vitest's one-minute contact
 * limit on a slow Windows machine, which fails a green run with "Timeout calling onTaskUpdate". Let it breathe.
 */
import { afterEach } from 'vitest';

const realSetTimeout = globalThis.setTimeout;
afterEach(() => new Promise<void>((resolve) => { realSetTimeout(resolve, 0); }));
