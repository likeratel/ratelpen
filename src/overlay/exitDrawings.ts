import type { ExitDrawings } from "../bridge";

/**
 * Whether this overlay shows its drawings. With `hide` they stay in memory
 * but out of sight while draw mode is off, also under the spotlight, and come
 * back unchanged when draw mode is turned on again. `clear` leaves nothing to
 * show, except drawings that were hidden when the setting was switched to it:
 * those stay out of sight too, since the overlay window is still on screen.
 */
export function drawingsVisible(
  active: boolean,
  exitDrawings: ExitDrawings,
): boolean {
  return active || exitDrawings === "keep";
}
