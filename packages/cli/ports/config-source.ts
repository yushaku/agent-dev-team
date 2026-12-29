import type { ProjectConfig } from '../domain/config.ts';

export interface ConfigSource {
  /** `.team/config.yaml` of the main checkout, with defaults for what it leaves out. */
  load(mainCheckout: string): Promise<ProjectConfig>;
}
