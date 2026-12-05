/**
 * Public entry points for the car-race game.
 *
 * Route-level components only, so the games registry can reference them without
 * pulling the whole game into its own chunk.
 */

export { default as CarRacePage } from "./CarRacePage";
export { default as Garage } from "./Garage";
export { default as RaceSetupPanel } from "./RaceSetupPanel";
export { default as RaceTrack } from "./RaceTrack";
