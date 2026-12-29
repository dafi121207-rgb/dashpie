# Dashpie Security Notes

- Current v0.1.0 has no login and no cloud service. Treat it as a single-device personal prototype.
- Local browser data is not encrypted by this app. Use device-level screen lock and protect browser profile access.
- Exported JSON backups are plaintext; store them somewhere private.
- Future cloud release must use Supabase Auth, RLS on every user-owned table, least-privilege access, server-only secrets, and tested restore procedures.
- Future MCP integration must use OAuth, narrow scopes, input validation, rate limiting, revocation, and audit logs. Write actions should require explicit user confirmation where appropriate.
