# Legacy Extended History importer

**Status: deployed legacy snapshot, not approved for reuse or redeployment.**

This directory tracks the source currently returned by Supabase for deployed function version 4 so that the deployed code is reviewable and version-controlled. It is intentionally not a hardened implementation.

## Verified risks

- Supabase's platform-level JWT verification is enabled, but the function does not authenticate the bearer token to a user identity or enforce an owner-only allowlist before constructing a service-role client.
- The function writes to `listening_events` in batches of 500 while parsing. A later parse, row-count, or reconciliation failure does not roll back earlier batches.
- `EXPECTED_SHA256` is a hard-coded constant. The source does not calculate a SHA-256 digest from the received bytes or compare the received file against that digest.
- The function writes that constant to `flowforge_import_batches.file_checksum` as if it had verified the file.
- It resets the fixed batch record to `running` and does not refuse a repeated invocation after the batch is already completed.
- The import is already complete. Do not invoke this endpoint again.

## Invocation check

A read-only Supabase Edge Function log search for this exact function path returned no invocation records in the 24-hour window from 2026-12-29 14:10 UTC to 2026-12-30 14:10 UTC. This is useful evidence that the endpoint was not observed being called during that window; it does **not** establish that no older or external caller exists. Continue the caller review before retirement.

## Required remediation before any future import

1. Establish whether any legitimate caller still depends on this endpoint. Inspect invocation logs and operational records without invoking it.
2. Prefer retiring the endpoint once caller review confirms it is no longer needed. Do not delete or redeploy it without owner approval.
3. If reuse is genuinely required, require a verified user identity and a server-side owner allowlist before any privileged operation. Never authorize using user-editable metadata.
4. Verify SHA-256 over the exact uploaded bytes against an independently verified canonical digest. Do not record a checksum as verified until the comparison succeeds.
5. Stage rows separately from `listening_events`. Do not promote any rows until the entire file has passed checksum, header, row-count, and schema validation.
6. Promote through one atomic, service-role-only database transaction/RPC. Keep staging and promotion resumable, idempotent, and bound to an immutable batch identity.
7. Enforce a completed-batch guard and reject mismatched file identity, checksum, expected count, or batch metadata.
8. Record accurate inserted, duplicate, rejected, and validated counts. Never hard-code duplicate counts.
9. Test wrong owner, missing/invalid token, altered file, truncated upload, malformed row, duplicate replay, interrupted upload, interrupted promotion, and concurrent invocation in an isolated environment.
10. Review Supabase function grants, RLS, storage access, logs, and the final migration before a separately approved deployment.

## Safety boundary

This commit only records the deployed source and the remediation plan. It does not change Supabase, invoke the importer, alter data or schema, change Make, or deploy anything.
