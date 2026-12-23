/**
 * LIFESPAN minigame kit — the shared engine and drawing layer for every rebuilt minigame.
 *
 *   loop.ts     fixed 1/120 s loop, pause, resize, DPR scaling, headless advance
 *   input.ts    held / just-pressed state, 120 ms press buffer, 100 ms tap-hold split, pointer
 *   camera.ts   follow + look-ahead, zoom, shake, slow motion, freeze frames
 *   people.ts   jointed person with poses and decade clothes; large conversational bust
 *   topdown.ts  people from above, walls, doors, light cones, line of sight, collision
 *   fx.ts       pooled particles: dust, sparks, sweat, confetti, rain, speed lines, popups, trails
 *   sound.ts    code-made sounds through the game's volume and mute settings, beat clock
 *   hud.ts      clock ring, stamina arc, one-line prompt with key/pad icons, speech bubble
 *   palette.ts  decade palettes and night/rain variants for London, New York and Berlin
 *   bot.ts      idle, one-button, masher and sensible-human test bots
 */
export * from './loop';
export * from './input';
export * from './camera';
export * from './fx';
export * from './sound';
export * from './hud';
export * from './palette';
export * from './people';
export * from './topdown';
export * from './bot';
