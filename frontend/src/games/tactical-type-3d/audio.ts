import { AudioManager } from "./game/AudioManager";

/*
 * One audio graph for the whole game.
 *
 * Every screen shares it: the menu plays the ambient bed, a run swaps the
 * intensity, and pausing suspends the context rather than tearing it down.
 * Creating an `AudioContext` per screen is how you end up with two music beds
 * playing over each other after a restart.
 */
export const tacticalAudio = new AudioManager();
