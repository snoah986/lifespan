/**
 * Must be the first import of the renderer: the page's Content-Security-Policy forbids eval, so Zod must not try its
 * JIT. Schemas are built at module load, so this has to run before any module that defines one.
 */
import { z } from 'zod';

z.config({ jitless: true });
