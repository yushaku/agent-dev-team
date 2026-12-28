// The only place `team` reads the environment.
export const env = process.env;
export const orcaBin = () => env.TEAM_ORCA_BIN || 'orca';
export const orcaEnvironment = () => env.TEAM_ORCA_ENV || 'local';
export const featureFromEnv = () => env.TEAM_FEATURE || '';
