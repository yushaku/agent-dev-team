// Prints Stricli's help of a command that declares nothing, for the completeness check's refused case.
import { buildApplication, buildCommand, buildRouteMap, run } from '@stricli/core';

const bad = buildCommand({
  func: () => {
    /* declaration only */
  },
  parameters: { flags: { a: { kind: 'parsed', parse: String, optional: true, brief: '' } } },
  docs: { brief: '', fullDescription: ['', '', 'Refused:', '', 'Example:', '  team bad'].join('\n') },
});
const root = buildRouteMap({ routes: { bad }, docs: { brief: 'fixture' } });
const app = buildApplication(root, { name: 'team', documentation: { disableAnsiColor: true } });
await run(app, process.argv.slice(2), { process });
