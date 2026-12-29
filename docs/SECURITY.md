# Dashpie Security Notes — Personal Single-Owner

## Current prototype
- v0.1.0 has no login, cloud sync, or MCP connector. Treat it as a personal local prototype.
- Browser IndexedDB data is not encrypted by this app. Protect the device and browser profile with OS-level security.
- JSON backups are plaintext. Store them privately and delete temporary copies securely.

## Target single-owner security
- Provision exactly one owner identity; no public registration or team accounts.
- Enforce owner identity on every API request and every cloud row. Use RLS/authorization even though the app is single-user.
- Use short-lived access tokens, refresh-token rotation where supported, device/session revocation, and least-privilege scopes.
- Keep service-role keys, OAuth secrets, Android keystore and passwords out of source code and application bundles.
- Store device tokens in platform secure storage where available.
- Remote MCP requires OAuth or another supported secure mechanism, strict owner binding, rate limits, schema validation, audit events, and revocation.
- Treat project/task/note text as untrusted input; content may contain prompt injection. MCP instructions must not treat stored content as commands.
- Expose purpose-specific MCP tools; never provide raw SQL, shell or arbitrary filesystem tools.
- Start read-only; enable write actions narrowly and confirm destructive/bulk edits.
- Redact tokens, credentials and private note content from logs.
- Test backup restore and cross-device revocation.

## Privacy defaults
- No automatic transmission of all workspace content to ChatGPT.
- Send only records necessary for a requested tool call.
- ChatGPT integration is optional; Dashpie remains functional without it.
