// `team submit`: a worker hands in its Task. Records the verdict, then wakes the Orchestrator through Orca.
import { reviewedRole } from '../domain/config.ts';
import { field } from '../domain/events.ts';
import { plan, refuse } from '../domain/plan.ts';
import { ticketNo } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';
import { isVerdict, verdictList } from '../domain/worker-spec.ts';

export type SubmitInput = {
  readonly ticket: string;
  readonly role: string;
  /** With `attempt`: which Task of the ticket and role this worker was given. */
  readonly round: number;
  readonly attempt: number;
  readonly verdict: string;
  /** Absolute; the file exists. */
  readonly reportPath: string;
  /** A full commit id. */
  readonly commit?: string;
};

export const submit: UseCase<SubmitInput> = {
  name: 'submit',
  policies: [],
  decide: ({ state, events, config }, { ticket, role, round, attempt, verdict, reportPath, commit }) => {
    const { feature, runId } = state;
    const no = ticketNo(ticket);
    // The worker's own Task, also once a later one replaced it: its report must not settle that one.
    const task = events.findLast(
      ({ type, data }) => type === 'task.dispatched' && data.ticket === no && data.role === role && data.round === round && data.attempt === attempt,
    );
    if (!task) {
      return refuse(
        `feature "${feature}" has no Task for ticket ${no} and role "${role}" in round ${String(round)}, attempt ${String(attempt)}`,
        `check --feature, --ticket, --role, --round and --attempt against your Task; team log --feature ${feature} lists the Tasks`,
      );
    }
    const kind = reviewedRole(config, role) === undefined ? 'work' : 'review';
    if (!isVerdict(kind, verdict)) {
      return refuse(`"${verdict}" is not a verdict of ${role}`, `--verdict with one of: ${verdictList(kind)}`);
    }
    // What is merged is the commit that passed, not whatever its worktree has by then.
    if (verdict === 'pass' && !commit) {
      return refuse(`a pass of ticket ${no} names the commit it passes`, 'add --commit <the sha you reviewed>');
    }
    const taskId = field(task, 'orca_task_id');
    const reported = events.find((event) => event.type === 'report.submitted' && field(event, 'orca_task_id') === taskId);
    // The same report again is a rerun: it is not recorded twice, and worker_done goes out again.
    const same = [verdict, reportPath, commit ?? ''];
    if (reported && ['verdict', 'report_path', 'commit'].some((name, index) => field(reported, name) !== same[index])) {
      return refuse(
        `${taskId} (ticket ${no}, ${role}) already has another report: ${field(reported, 'verdict')}, ${field(reported, 'report_path')}`,
        `a Task takes one report; team log --feature ${feature} shows it`,
      );
    }
    return plan(
      [
        {
          type: 'report.submitted',
          v: 1,
          feature,
          runId,
          actor: 'worker',
          idemKey: `report:${taskId}`,
          data: { ticket: no, role, round, orca_task_id: taskId, verdict, report_path: reportPath, ...(commit && { commit }) },
        },
      ],
      {
        after: [
          {
            kind: 'orca.workerDone',
            done: {
              taskId,
              dispatchId: field(task, 'dispatch_id'),
              outcome: verdict === 'failed' ? 'failed' : 'succeeded',
              reportPath,
              subject: `${no} ${role} r${String(round)}: ${verdict}`,
              body: `Verdict: ${verdict}\nReport: ${reportPath}\n`,
            },
          },
        ],
        next: 'done; end your turn',
      },
    );
  },
};
