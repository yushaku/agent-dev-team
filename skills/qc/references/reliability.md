# Reliability, compatibility & deploy

Skills: `observability-and-instrumentation` (logs, metrics, traces), `shipping-and-launch` (rollout and rollback), `best-practices` (web compatibility and console errors).

- **Failure:** dependency down, timeout, disk full, bad config: the app degrades with a clear error, does not corrupt data and recovers when the dependency returns.
- **Retries:** bounded, with backoff; background jobs are idempotent and resume after a crash.
- **Observability:** new paths log the failure with context IDs and expose a metric or trace the team already watches.
- **Config:** new settings come from the environment with safe defaults and are documented; the app refuses to start on an invalid value.
- **Compatibility:** old clients, stored data, cached payloads and queued messages keep working; supported browsers, OS and runtime versions per the project's support list; no console errors.
- **Deploy:** CI green; build reproducible; migrations ordered before the code that needs them; feature flag or rollback path stated; new env vars and secrets listed for each environment.

Evidence: fault-injection steps and output, CI run link, the rollback steps you checked.
