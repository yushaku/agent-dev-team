# config

Purpose: what `team` reads from outside its state: environment variables and `.team/config.yaml` (a YAML subset).

Exports: `env.ts` (the only reader of `process.env`), `load.ts` `loadConfig(file)`, `yaml.ts` `parseYaml(text)`, `refusal.ts` `Refusal` (a command refused; `main.ts` prints it).

Used by: `gate`, and the `state/` and `orca/` modules.
