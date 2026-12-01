import type { ExitDrawings } from "../bridge";

/**
 * Whether this overlay shows its drawings. With `hide` they stay in memory
 * but out of sight while draw mode is off, also under the spotlight, and come
 * back unchanged when draw mode is turned on again.
 */
export function drawingsVisible(
  active: boolean,
  exitDrawings: ExitDrawings,
): boolean {
  return active || exitDrawings !== "hide";
}
