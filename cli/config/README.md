# config

Purpose: what `team` reads from outside its state: environment variables and `.team/config.yaml` (a YAML subset).

Exports: `env.ts` (the only reader of `process.env`), `json.ts` (readers for unknown JSON), `load.ts` `loadConfig(file)`, `project.ts` `readProject(teamDir)` (the fields commands use), `catalog.ts` `routingFor` and `tierRank`, `yaml.ts` `parseYaml(text)`, `refusal.ts` `Refusal` (a command refused; `main.ts` prints it).

Used by: every command and module.
