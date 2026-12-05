/**
 * Live Arena — logic surface.
 *
 * Arena sessions share the stage/pitch simulation: hype, composure, stamina, timing windows,
 * safe moves and showstoppers. Re-exporting it here keeps the arena module self-contained for
 * harness checks while the proven implementation stays in one place.
 */
export * from '../live_performance/logic';

export const LIVE_ARENA_MODULE_ID = 'live_arena';
