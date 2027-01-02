# Phase 5.9F — OpenBot production MCP acceptance

**Date:** 2027-01-02 (Asia/Jakarta)  
**Status:** Passed for the OpenBot client.

## Deployment evidence

- PR [#75 — Secure project write tools and owner-reviewed proposals](https://github.com/dafi121207-rgb/dashpie/pull/75) was squash-merged into `main` at `1bc0b02126dc1e822e17bff716d354dedf6a7db5`.
- Production migration `dashpie_mcp_project_writes` is recorded in Supabase as version `20270102101604`.
- Supabase Edge Function `dashpie-mcp` is active at version 4.
- The OpenBot OAuth client has active consent, MCP read enabled, and MCP write enabled.

## Owner-confirmed live acceptance

| Check | Result | Evidence |
| --- | --- | --- |
| OpenBot reconnect / updated tool discovery | Passed | Owner confirmed the new project tools appeared. |
| `dashpie_get_project` | Passed | Existing project `zed` and the temporary test project were read successfully. |
| `dashpie_create_project` | Passed | Temporary project was created and returned its project ID. |
| Create synchronization | Passed | Owner confirmed the new project appeared in Dashpie mobile. |
| `dashpie_update_project` | Passed | Owner confirmed the update call succeeded. |
| Update synchronization | Passed | Owner confirmed the changed project data appeared on mobile. |

Temporary test record:
- Name: `MCP Project Write Test`
- Project ID: `f4ef9912-71db-4f1e-953d-a1c758fd0bec`
- Initial status/priority: `Planning` / `Low`
- Initial version: `1`
- No deletion is claimed. Dashpie MCP intentionally does not expose project deletion.

## CI evidence

All six workflows for the PR #75 merge commit completed successfully:

- [Supabase MCP Edge Function](https://github.com/dafi121207-rgb/dashpie/actions/runs/53283377530)
- [CI](https://github.com/dafi121207-rgb/dashpie/actions/runs/53283377507)
- [Pages build/deploy workflow](https://github.com/dafi121207-rgb/dashpie/actions/runs/53283377526)
- [Supabase Database Baseline](https://github.com/dafi121207-rgb/dashpie/actions/runs/53283377686)
- [Android Build](https://github.com/dafi121207-rgb/dashpie/actions/runs/53283377502)
- [Windows Desktop Build](https://github.com/dafi121207-rgb/dashpie/actions/runs/53283377724)

## Validation boundary

This is an end-to-end acceptance result for OpenBot only. It does not establish that Claude, Gemini CLI, MCP Inspector, or ChatGPT custom MCP connectors have independently passed live authentication and write tests.

The owner-approved direct task/project write grant remains per OAuth client. Proposal decisions remain owner-only inside Dashpie. The MCP server exposes no task/project delete or bulk-delete tools.

## Remaining project-level gates

- The full isolated encrypted-backup restore rehearsal remains deferred / not passed by owner decision.
- The MCP Inspector SEP-2352 issuer-stamp warning remains unresolved and is specific to Inspector's stored OAuth credential state.
- GitHub Pages environment protection has not been verified.
- Local EXE/APK checksum comparison on the owner's device remains unrecorded.
- Supabase reports leaked-password protection disabled. The connected Supabase organization is on the Free plan; current Supabase documentation limits this feature to Pro and above, so an owner-approved plan upgrade is required.
- Supabase reports multiple permissive SELECT policies on projects/tasks/notes; this is a performance lint warning, not proof of RLS bypass.

Do not mark the full Dashpie project 100% complete until the remaining required gates are explicitly resolved or the owner formally narrows the finalization scope.
