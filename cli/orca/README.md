# orca

Purpose: calls to the Orca CLI.

Exports: `client.ts` `orcaCall(args)`: runs `orca ... --environment $TEAM_ORCA_ENV --json`, returns `.result`, refuses with the receipt. The binary is `$TEAM_ORCA_BIN`. `identity.ts` `identity()`: this session's terminal, Orca session, agent, kind and repo, null where unknown.

Used by: every command that calls Orca, and `agents/`.
