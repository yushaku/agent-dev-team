// The telemetry when OTEL_EXPORTER_OTLP_ENDPOINT is unset. An OTLP adapter, loaded lazily, replaces it when set.
import type { Telemetry } from '../ports/telemetry.ts';

export const noopTelemetry: Telemetry = {
  span: (_name, _attributes, work) => work(),
  traceId: () => '',
  flush: () => Promise.resolve(),
};
