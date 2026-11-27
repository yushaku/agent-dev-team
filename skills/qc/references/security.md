# Security

Skills: `security-review` (OWASP-based code review), `find-bugs`; `gha-security-review` when `.github/workflows/` changes.

- **Authorization:** every new endpoint, action and query checks the caller's rights; access another user's or tenant's record by ID.
- **Input:** injection (SQL, command, template), XSS, path traversal and SSRF probed at each new input.
- **Auth and sessions:** login, logout, token expiry and password reset flows still hold; cookies `HttpOnly`, `Secure`, `SameSite`.
- **Secrets:** none in code, logs, error messages, client bundles or test fixtures (`git diff <base> | rg -i 'key|secret|token|password'`).
- **Personal data:** collected only as the spec says, masked in logs, deleted or exported per policy.
- **Uploads:** type, size and name checked; files stored outside the web root.
- **Dependencies:** the ecosystem audit (`npm audit`, `pip-audit`, `cargo audit`, `govulncheck`) shows no new high or critical issue; new packages are maintained and licensed for use.
- **Headers:** CORS, CSRF protection and security headers unchanged or tightened.

Evidence: request and response proving access or denial, audit output.
