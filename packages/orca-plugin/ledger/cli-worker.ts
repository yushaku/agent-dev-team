import { required } from './json.ts';
import { parentPort } from 'node:worker_threads';
import { discover } from './commands.ts';

required(parentPort).postMessage(JSON.stringify(discover()));
