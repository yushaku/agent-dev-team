// `team gate open <gate> --material <path>`: the reference use case; copy its shape for a new command.
import { teamOf } from '../domain/command.ts';
import { resolveGate } from '../domain/next.ts';
import { plan, refuse } from '../domain/plan.ts';
import type { Policy } from '../domain/policy.ts';
import type { UseCase } from '../domain/use-case.ts';

const gates = new Set(['gate1', 'gate2']);

export type GateOpenInput = { readonly gate: string; readonly material: string };

const notOpenAlready: Policy<GateOpenInput> = {
  id: 'gate-open-once',
  severity: 'warn',
  check: ({ state }, { gate }) =>
    state.gates[gate] === 'open' ? { message: `${gate} is already open`, fix: resolveGate(gate, teamOf(state.feature)) } : undefined,
};

export const gateOpen: UseCase<GateOpenInput> = {
  name: 'gate open',
  policies: [notOpenAlready],
  decide: ({ state }, { gate, material }) =>
    gates.has(gate)
      ? plan([
          {
            type: 'gate.opened',
            v: 1,
            feature: state.feature,
            runId: state.runId,
            actor: 'orchestrator',
            data: { gate, material },
          },
        ])
      : refuse(`no gate ${gate}`, `${teamOf(state.feature)('gate open <gate1 or gate2>')} --material <path>`),
};
