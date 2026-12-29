// Which catalog entry a role launches on: a rule with an order, so an alias in several tiers needs no flag.
import { type CatalogEntry, type ProjectConfig, tierNames } from './config.ts';

export type Picked = CatalogEntry & { readonly alias: string };
/** What `refuse(message, fix)` takes. */
export type NotPicked = { readonly message: string; readonly fix: string };

/** `--catalog`, else the first alias of the tier (`--tier`, then the role's own), the role's `prefer` first. */
export function pickAlias(config: ProjectConfig, role: string, flags: { readonly catalog?: string; readonly tier?: string } = {}): Picked | NotPicked {
  if (flags.catalog !== undefined) {
    return (
      entry(config, flags.catalog) ?? {
        message: `catalog alias "${flags.catalog}" is unknown or disabled`,
        fix: `--catalog with one of: ${names(Object.keys(config.catalog))}`,
      }
    );
  }
  const spec = Object.hasOwn(config.roles, role) ? config.roles[role] : undefined;
  if (!spec) {
    return { message: `role "${role}" is unknown`, fix: `use one of: ${names(Object.keys(config.roles))}, or add it under models.roles in .team/config.yaml` };
  }
  const wanted = flags.tier ?? spec.tier;
  const tier = tierNames.find((name) => name === wanted);
  if (!tier) {
    return { message: `tier "${wanted}" is unknown`, fix: `--tier with one of: ${names(tierNames)}` };
  }
  const aliases = config.tiers[tier];
  const alias = spec.prefer?.find((name) => aliases.includes(name)) ?? aliases.at(0);
  const picked = alias === undefined ? undefined : entry(config, alias);
  return (
    picked ?? {
      message: `tier "${tier}" has no enabled catalog alias for ${role}`,
      fix: `add one to models.tiers.${tier} in .team/config.yaml, or pass --tier or --catalog`,
    }
  );
}

const entry = ({ catalog }: ProjectConfig, alias: string): Picked | undefined => {
  const found = Object.hasOwn(catalog, alias) ? catalog[alias] : undefined;
  return found && { alias, ...found };
};

const names = (list: readonly string[]): string => list.join(', ') || '(none)';
