// The only place `team` reads the environment.
const env = process.env;

export const featureFromEnv = (): string | undefined => env.TEAM_FEATURE;
