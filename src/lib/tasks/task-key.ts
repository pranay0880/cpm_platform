/**
 * Task keys: "P<project number>-<serial>", e.g. "P1-0001".
 * The serial counts up per project across all types and never changes, so a key stays
 * valid for the life of the task (moving it between sprints/releases does not touch it).
 * Plain module: shared by the app and scripts/*.mts.
 */
const SERIAL_DIGITS = 4;

export function buildTaskKey(projectNumber: number, seq: number): string {
  return `P${projectNumber}-${String(seq).padStart(SERIAL_DIGITS, '0')}`;
}
