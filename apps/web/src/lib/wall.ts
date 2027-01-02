export const WALL_PULSE = 'whisper:pulse';

/** Sends a ring of light through the background. */
export const pulseWall = () => window.dispatchEvent(new Event(WALL_PULSE));
