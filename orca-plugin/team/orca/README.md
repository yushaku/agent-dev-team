# orca

Purpose: calls to the Orca CLI.

Exports: `client.ts` `orcaCall(args)`: runs `orca ... --environment $TEAM_ORCA_ENV --json`, returns `.result`, refuses with the receipt. The binary is `$TEAM_ORCA_BIN`.

Used by: every command that calls Orca, and `agents/`.
