// A child span for every call out of the process: Orca, Git, the store append and project hooks.
// Every store a command opens also sends telemetry the events it lacks, as the command lets go of it.
import { dirname } from 'node:path';
import { checkRoles } from '../domain/config.ts';
import type { Telemetry } from '../ports/telemetry.ts';
import { resolvePlace } from './context.ts';
import type { Deps } from './deps.ts';

/** Every method of the port under its own span; the ports are plain objects of functions. */
function spanned<Port extends object>(telemetry: Telemetry, prefix: string, port: Port): Port {
  const methods = Object.entries(port as Record<string, (...args: unknown[]) => unknown>).map(
    ([name, method]) => [name, (...args: unknown[]) => telemetry.effect(`${prefix} ${name}`, () => method(...args))] as const,
  );
  return Object.fromEntries(methods) as Port;
}

/** For the command that returned before it opened the project's store. `deps` are the instrumented ones: closing exports. */
export async function catchUp(deps: Deps): Promise<void> {
  try {
    const { storePath } = await resolvePlace(deps);
    if (await deps.isFile(storePath)) {
      // For the roles the export carries; a broken config still lets the events out.
      await deps.config.load(dirname(dirname(storePath))).catch(() => undefined);
      deps.openStore(storePath).close();
    }
  } catch {
    // Fail-open: outside a repository or on a store that cannot be opened, there is nothing to send.
  }
}

export function instrumented(deps: Deps): Deps {
  const { telemetry } = deps;
  // The export is synchronous and a config load is not: each load leaves the roles that review for it.
  const reviewRoles = new Map<string, readonly string[]>();
  return {
    ...deps,
    git: spanned(telemetry, 'git', deps.git),
    orca: spanned(telemetry, 'orca', deps.orca),
    hooks: (cwd) => spanned(telemetry, 'hook', deps.hooks(cwd)),
    config: {
      load: async (mainCheckout) => {
        const config = await deps.config.load(mainCheckout);
        reviewRoles.set(mainCheckout, checkRoles(config));
        return config;
      },
    },
    openStore(path) {
      const store = deps.openStore(path);
      return {
        ...store,
        append: (events, openFeature) => telemetry.effect('store append', () => store.append(events, openFeature)),
        close: () => {
          // `<project>/.team/team.db`
          const project = dirname(dirname(path));
          telemetry.export(project, (seq) => store.readAfter(seq), reviewRoles.get(project));
          store.close();
        },
      };
    },
  };
}
