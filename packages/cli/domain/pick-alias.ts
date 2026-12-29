// Which catalog entry a role launches on: a rule with an order, so an alias in several tiers needs no flag.
import { type CatalogEntry, type ProjectConfig, type Tier, tierNames } from './config.ts';

export type Picked = CatalogEntry & {
  readonly alias: string;
  /** The tier it came from; absent with `--catalog`. */
  readonly tier?: Tier;
  /** The role's own tier was empty, so `tier` is another one. */
  readonly fallback: boolean;
};
/** What `refuse(message, fix)` takes. */
export type NotPicked = { readonly message: string; readonly fix: string };

/** Where a role goes when its own tier is empty. */
const fallbackOrder: readonly Tier[] = ['work', 'top', 'fast'];

/**
 * The role must be in the config. `--catalog`, else the first alias of the tier, the role's `prefer` first. The tier: `--tier`, which must have an
 * alias, else the role's own, else the first of `fallbackOrder` that has one.
 */
export function pickAlias(config: ProjectConfig, role: string, flags: { readonly catalog?: string; readonly tier?: string } = {}): Picked | NotPicked {
  const spec = Object.hasOwn(config.roles, role) ? config.roles[role] : undefined;
  if (!spec) {
    return { message: `role "${role}" is unknown`, fix: `use one of: ${names(Object.keys(config.roles))}, or add it under models.roles in .team/config.yaml` };
  }
  if (flags.catalog !== undefined) {
    return Object.hasOwn(config.catalog, flags.catalog)
      ? { alias: flags.catalog, ...config.catalog[flags.catalog], fallback: false }
      : { message: `catalog alias "${flags.catalog}" is unknown or disabled`, fix: `--catalog with one of: ${names(Object.keys(config.catalog))}` };
  }
  const asked = tierNames.find((name) => name === flags.tier);
  if (flags.tier !== undefined && !asked) {
    return { message: `tier "${flags.tier}" is unknown`, fix: `--tier with one of: ${names(tierNames)}` };
  }
  const own = asked ?? spec.tier;
  const tier = [own, ...(asked ? [] : fallbackOrder)].find((name) => config.tiers[name].length > 0);
  if (!tier) {
    return asked
      ? { message: `tier "${asked}" has no enabled catalog alias`, fix: `add one to models.tiers.${asked} in .team/config.yaml, or leave out --tier` }
      : { message: 'no tier has an enabled catalog alias', fix: `add one to models.tiers.${own} in .team/config.yaml, or pass --catalog` };
  }
  const aliases = config.tiers[tier];
  const alias = spec.prefer?.find((name) => aliases.includes(name)) ?? aliases[0];
  return { alias, ...config.catalog[alias], tier, fallback: tier !== own };
}

const names = (list: readonly string[]): string => list.join(', ') || '(none)';
