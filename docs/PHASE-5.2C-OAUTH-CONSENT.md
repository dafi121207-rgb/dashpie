# Phase 5.2C — OAuth consent UI

## Status

The consent screen and client-side OAuth flow are implemented in the Dashpie PWA source. This is a preparation change only:

- Supabase OAuth Server remains **disabled** in the production project.
- Dynamic Client Registration remains **disabled**.
- No OAuth clients or grants have been created.
- No JWT signing keys have been rotated or revoked.
- No Edge Function has been deployed by this change.

## Route

The app recognizes:

`/oauth/consent?authorization_id=<opaque-id>`

This route is rendered outside the normal workspace shell but still uses the existing owner sign-in gate. If the owner is signed out, the existing sign-in form is shown without dropping the current URL or `authorization_id`. After sign-in, the consent screen loads.

The route must be deployed on a public HTTPS origin configured as Supabase Auth's Site URL, and the hosting provider must support SPA deep-link fallback for `/oauth/consent`. The current GitHub Pages workflow is only a build/deploy workflow; the repository's Pages site is not currently an active public Dashpie origin. Do not enable OAuth Server until a working HTTPS consent URL has been verified from a clean browser session.

## Authorization protocol

The screen uses the existing owner session and the Supabase Auth OAuth authorization endpoints:

- `GET /auth/v1/oauth/authorizations/{authorization_id}` — read the pending client, user, redirect URI and requested scopes.
- `POST /auth/v1/oauth/authorizations/{authorization_id}/consent` with `{ "action": "approve" }` — approve.
- The same POST endpoint with `{ "action": "deny" }` — deny.

Requests include the project's public publishable key and the current owner's access token. No service-role or secret key is included in browser code. The authorization ID is validated before it is inserted into a request path. The returned redirect URL is restricted to HTTP(S).

The response is checked against the currently authenticated owner user ID before showing the consent prompt. If the Auth server indicates that consent already exists, the user is redirected to the server-provided URL.

## Consent UI

The screen displays:

- requesting client name and registered website URI;
- the account email to which the request applies;
- the registered redirect URI;
- every requested OAuth scope, with friendly labels for common OIDC scopes;
- explicit Allow and Deny actions.

Unknown scopes remain visible by their exact scope string rather than being hidden or silently interpreted.

## Validation and remaining gates

Automated tests cover authorization ID validation, scope parsing, HTTP(S)-only redirects and the pending-vs-existing-consent response shape.

Before enabling OAuth in Supabase:

1. Deploy the PWA to a stable HTTPS origin with SPA deep-link fallback.
2. Open the exact `/oauth/consent` URL directly and verify it loads (not a 404).
3. Verify owner sign-in works from a fresh browser session and the query parameter survives login.
4. Configure the Site URL and authorization path in Supabase.
5. Enable OAuth Server while keeping Dynamic Client Registration disabled initially.
6. Test using a manually registered test OAuth client and verify both approve and deny flows.
7. Only then decide whether to enable Dynamic Client Registration. Registration allows arbitrary clients to attempt to register, so user approval and client monitoring must remain enabled.

## Security notes

- This page does not grant access by itself; Supabase Auth validates the pending authorization and issues/denies the authorization code.
- Never trust client-supplied scope descriptions. Render the exact scopes returned by Supabase.
- Keep the existing owner session and RLS as the authorization boundary.
- MCP tools must still enforce read-only access for MCP OAuth clients independently of this consent screen. Consent is not a substitute for database authorization.
