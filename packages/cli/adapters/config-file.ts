// `.team/config.yaml`. Reading roles, policies and hooks from the file comes with the first command that needs them.
import { defaultConfig } from '../domain/config.ts';
import type { ConfigSource } from '../ports/config-source.ts';

export const configFile: ConfigSource = {
  load: () => Promise.resolve(defaultConfig),
};
