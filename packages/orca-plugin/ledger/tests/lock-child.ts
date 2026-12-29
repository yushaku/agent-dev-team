import { format } from 'node:util';
// Test helper: take the ingest lock for <home>, print "held" or "refused", then keep it until killed or stdin closes.
import { acquire } from '../lock.ts';
const got = acquire(process.argv[2], 'child-' + String(process.pid));
if ('by' in got) {
  process.stdout.write(format('refused ' + got.by) + '\n');
  process.exit(0);
}
process.stdout.write(format('held ' + String(process.pid)) + '\n');
process.stdin.resume();
process.stdin.on('end', () => {
  got.held.release();
  process.exit(0);
});
setInterval(() => {}, 1 << 30);
