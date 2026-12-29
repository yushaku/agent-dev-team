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
  readonly verdict: string;
  /** Absolute; the file exists. */
  readonly reportPath: string;
  /** A full commit id. */
  readonly commit?: string;
};

export const submit: UseCase<SubmitInput> = {
  name: 'submit',
  policies: [],
  decide: ({ state, events, config }, { ticket, role, verdict, reportPath, commit }) => {
    const { feature, runId } = state;
    const no = ticketNo(ticket);
    // Only the latest: an earlier Task without a report was replaced, and answering it would hide this one's.
    const task = events.findLast((event) => event.type === 'task.dispatched' && field(event, 'ticket') === no && field(event, 'role') === role);
    if (!task) {
      return refuse(
        `feature "${feature}" has no Task for ticket ${no} and role "${role}"`,
        `check --feature, --ticket and --role against your Task; team log --feature ${feature} lists the Tasks`,
      );
    }
    const kind = reviewedRole(config, role) === undefined ? 'work' : 'review';
    if (!isVerdict(kind, verdict)) {
      return refuse(`"${verdict}" is not a verdict of ${role}`, `--verdict with one of: ${verdictList(kind)}`);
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
    const { round } = task.data;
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
