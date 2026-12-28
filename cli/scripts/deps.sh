# Every dev script of package.json starts here.
[ -d node_modules ] || { echo "team: cli dependencies are missing; run pnpm --dir cli install" >&2; exit 1; }
