// `team solo`, still bash, writes its report through this:
// node skeleton-cli.ts <path> <role> <run> <task> <dispatch> <workspace> <branch>
import { writeSkeleton } from './skeleton.ts';

const [path = '', role = '', run = '', task = '', dispatch = '', workspace = '', branch = ''] = process.argv.slice(2);
writeSkeleton({ path, role, run, task, dispatch, workspace, branch });
