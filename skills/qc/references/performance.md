# Performance & load

Skills: `performance` (web loading), `core-web-vitals` (LCP, INP, CLS), `k6` (load test scripts).

- **Baseline:** measure on the base branch and on the change with the same data and command; report both numbers.
- **Backend:** p50/p95 latency and query count per changed endpoint; work per request does not grow with total data size.
- **Frontend:** bundle size delta, LCP, INP and CLS on the changed pages; no request waterfalls or re-render loops.
- **Load:** a k6 smoke run (few users, short) on local or staging; a full load or stress run waits for the PO's OK. Report throughput, p95 and error rate.
- **Resources:** memory and connections stay flat across repeated runs; caches have limits and expiry.
- **Targets:** compare against ADR, `perf_notes` or ticket targets; without targets, a regression over 20% is a finding.

Evidence: commands, raw numbers and the environment they ran on.
