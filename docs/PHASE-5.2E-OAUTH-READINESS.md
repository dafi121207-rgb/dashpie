# Phase 5.2E — Supabase OAuth activation readiness

**Status:** Preflight audit complete; hosted Auth configuration and OAuth activation are intentionally not changed.

## 1. Verified deployment and project state

- PWA base URL: `https://dafi121207-rgb.github.io/dashpie/`.
- Main commit: `d75d2c3d7e65a71a9e8571d5e610c4abf6361b9b`.
- GitHub Actions on that commit: CI, Android Build, Windows Desktop Build, and GitHub Pages deployment all completed successfully.
- The owner confirmed homepage sign-in and PWA↔Android sync.
- The deployed app implements `/oauth/consent` and GitHub Pages SPA fallback. A clean-browser, direct consent-route test with a real authorization request is still outstanding.
- Supabase project `dbqobifiivrnumycfgqo` is `ACTIVE_HEALTHY`.
- Live Auth tables currently contain 0 OAuth clients, 0 OAuth authorizations, and 0 OAuth consents.
- No Supabase Edge Functions are deployed.
- Seven remote migrations exist, but their source files and the local `supabase/config.toml` are not in the repository.
- The connected Supabase operations do not expose Auth dashboard configuration read/write. The current OAuth Server toggle, Site URL, and authorization path therefore cannot be changed or independently re-read through this connection. The last recorded owner/audit state is OAuth Server OFF and Dynamic Client Registration OFF; verify those flags in the dashboard before any activation.

## 2. Intended Auth URL configuration (not yet applied)

The current site is a GitHub Pages project site with the `/dashpie` base path. Supabase documentation says the authorization UI URL is formed by combining the Auth Site URL and the OAuth authorization path.

| Setting | Intended value |
|---|---|
| Authentication → URL Configuration → Site URL | `https://dafi121207-rgb.github.io/dashpie` |
| Authentication → OAuth Server → Authorization Path | `/oauth/consent` |
| OAuth Server | Keep OFF until the security gates below pass |
| Dynamic Client Registration | Keep OFF |

Expected final consent route:

`https://dafi121207-rgb.github.io/dashpie/oauth/consent`

Do not save these values until the route-level test confirms that the Pages base path is preserved when Supabase combines Site URL and Authorization Path. Keep the existing login redirect URLs intact. Supabase's current setup guide: https://supabase.com/docs/guides/auth/oauth-server/getting-started

## 3. Production security blocker found

A read-only live query confirmed the current public RLS policy design:

- `dashboards`, `widget_instances`, `projects`, `tasks`, `notes`, and `profiles` each have an `ALL` policy for role `authenticated`, guarded by `auth.uid() = user_id` and `private.is_dashpie_owner()`.
- `audit_events` has owner-scoped SELECT and INSERT policies.
- `device_sessions`, `sync_events`, and `sync_mutations` have owner-scoped SELECT policies.
- These policies do not check `auth.jwt() ->> 'client_id'`.

Supabase OAuth access tokens use the `authenticated` role and include a `client_id` claim. Existing RLS policies continue to apply to those tokens. OAuth scopes such as `openid`, `email`, and `profile` do not restrict database access. Because current owner policies only check the user ID/owner, an OAuth token issued to the owner could inherit broad workspace permissions. Existing owner RPC boundaries also need a client-aware review, not just table-policy review.

This is a release blocker, not a cosmetic follow-up. Do not enable OAuth Server, create a test client, or approve an OAuth request until Phase 5.2H has denied OAuth-client access by default and tested the direct-session compatibility path.

Official Supabase guidance: https://supabase.com/docs/guides/auth/oauth-server/token-security

## 4. Required order

1. **5.2D route verification:** open the exact consent route in a clean browser and verify the SPA fallback; verify the authorization query parameter survives sign-in.
2. **5.2F baseline recovery:** recover and review all seven migration sources and the Supabase CLI config before applying production changes.
3. **5.2G private owner-config RLS:** apply only after reviewing the migration baseline; verify the existing SECURITY DEFINER owner lookup and sync/device RPCs continue to work.
4. **5.2H OAuth default-deny:** distinguish direct Dashpie sessions (`client_id` absent) from OAuth tokens (`client_id` present) at every workspace table and callable RPC boundary. Default OAuth access must be denied. Test that PWA, Android, and Windows direct sessions retain existing CRUD/sync behavior.
5. **OAuth activation test:** only after the above gates pass, configure Site URL/path, enable OAuth Server, manually register a controlled test client, and test both Allow and Deny. Keep Dynamic Client Registration OFF. Use a public client for a browser/MCP client unless a server-side confidential client is specifically required; never put a client secret in frontend code.

Phase 5.4 may then add explicit, allowlisted, read-only access for approved MCP client IDs. It must not reopen broad CRUD access.

## 5. No changes made to production

This audit made no changes to Auth settings, JWT signing keys, OAuth registrations, database schema, RLS policies, RPCs, or Edge Functions. Do not rotate JWT keys as part of this phase.
