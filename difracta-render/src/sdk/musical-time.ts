/** The Installation tempo for this frame, with Delay Compensation applied to its phase. */
export interface MusicalTime {
  readonly bpm: number;
  /** Fractional quarter-note index from the grid origin, or null while its clock is unresolved. */
  readonly beat: number | null;
}
