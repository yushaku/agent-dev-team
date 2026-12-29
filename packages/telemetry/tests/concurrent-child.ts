import { appendTelemetry } from '../src/index.ts';
import { resource, span } from './fixtures.ts';

const [db = '', writer = '', count = '0'] = process.argv.slice(2);
for (let i = 0; i < Number(count); i++) {
  const result = appendTelemetry(db, { resource, spans: [span({ traceId: writer, spanId: String(i) })] });
  if (!result.ok) {
    process.stderr.write(result.error);
    process.exitCode = 1;
  }
}
