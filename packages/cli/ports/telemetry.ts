/** Observation only: nothing `team` decides reads it back, and a failing exporter never fails a command. */
export interface Telemetry {
  span<T>(name: string, attributes: Readonly<Record<string, string>>, work: () => Promise<T>): Promise<T>;
  /** The current trace ('' when none), stored on each event so a row leads to its trace. */
  traceId(): string;
  /** Bounded wait for export before the process exits. */
  flush(): Promise<void>;
}
