# API & third parties

Skills: `api-and-interface-design` (contracts and boundaries), `public-api-design-review` (REST checklist) for public or partner APIs.

- **Contract:** request and response match the schema or docs (OpenAPI, types, README); fields removed or renamed break no existing client.
- **Status codes:** 2xx, 400 for invalid input, 401/403 for auth, 404, 409 for conflicts, 422 or 400 per project convention; one error envelope.
- **Validation:** missing, extra, wrong-type and oversized fields rejected with a clear message.
- **Lists:** pagination, sorting and filtering stable on ties and on the last page.
- **Idempotency:** retried writes (same idempotency key or request) do the work once.
- **Third parties:** timeout set on every call; retries with backoff only for safe operations; provider errors, 429 and slow responses handled and logged; webhooks verify signatures and tolerate duplicates and out-of-order delivery; credentials come from config.
- **Doubles:** mocks match the provider's real contract (recorded sandbox response or docs), including error payloads.

Evidence: `curl` or HTTP client transcripts with status and body.
