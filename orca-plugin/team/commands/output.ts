export const say = (line: string) => process.stdout.write(line + '\n');
export const note = (line: string) => process.stderr.write(line + '\n');

/** One-line marker on stderr; the dashboard ledger reads it to attach the session to the Run (ledger/session.ts). */
export const mark = (team: string, run: string, more: Record<string, string> = {}) => note(JSON.stringify({ team, run, ...more }));
