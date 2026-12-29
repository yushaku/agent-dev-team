// The only place `team` reads the environment.
const env = process.env;

export const featureFromEnv = (): string | undefined => env.TEAM_FEATURE;
/** The Orca CLI; a test points it at a fake. */
export const orcaBin = (): string => env.TEAM_ORCA_BIN ?? 'orca';
