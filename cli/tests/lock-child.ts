// Takes the run.json lock of argv[2], writes argv[3] and hangs until killed.
import { writeFileSync } from 'node:fs';
import { withLock } from '../state/lock.ts';

const [dir = '', ready = ''] = process.argv.slice(2);
withLock(dir, () => {
  writeFileSync(ready, 'held');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60_000);
});
