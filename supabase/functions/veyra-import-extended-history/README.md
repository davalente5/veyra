# Legacy Extended History importer

**Status: deployed legacy snapshot, not approved for reuse or redeployment.**

This directory tracks the source currently returned by Supabase for deployed function version 4 so that the deployed code is reviewable and version-controlled. It is intentionally not a hardened implementation.

## Verified risks

- Supabase's platform-level JWT verification is enabled, but the function does not authenticate the bearer token to a user identity or enforce an owner-only allowlist before constructing a service-role client. A valid gateway token is not proof that the caller is the owner; the handler must verify the user identity and apply an explicit server-side allowlist before using service-role privileges.
- The function writes to `listening_events` in batches of 500 while parsing. A later parse, row-count, or reconciliation failure does not roll back earlier batches.
- `EXPECTED_SHA256` is a hard-coded constant. The source does not calculate a SHA-256 digest from the received bytes or compare the received file against that digest.
- The hard-coded checksum differs from the checksum recorded for the completed canonical import batch. The function would write its constant to `flowforge_import_batches.file_checksum` as if it had verified the file.
- It resets the fixed batch record to `running` and does not refuse a repeated invocation after the batch is already completed.
- The import is already complete. Do not invoke this endpoint again.

## Historical Make caller investigation

Two inactive Make scenarios were found. Both have zero incomplete executions; neither is currently active.

- Scenario `7637737`, **Veyra | Historical Spotify Archive Import**, had one failed run on 2026-12-29 at 15:28:46 UTC. Its HTTP module returned 500; the recorded response detail was `Dropbox download failed: HTTP 403`. The run's stored module input included a private importer-token input. Do not copy that value into source control or chat. Treat it as exposed in retained execution data and rotate it if it remains valid, with owner approval.
- Scenario `7638062`, **Veyra | Import Historical Spotify Archive**, had one failed run on 2026-12-29 at 15:49:43 UTC. The Dropbox module successfully retrieved the 66,768,339-byte canonical CSV, but the following HTTP module failed with `Service Unavailable`. Its stored HTTP module configuration sent the project's public anon JWT in the `Authorization` and `apikey` headers. Supabase runtime logs for deployed function version 4 around the same attempt include three `ReadableStream.pipeTo` type errors. The deployed code calls Web `ReadableStream.pipeTo(parser.writable)`, but `csv-parse`'s `parse()` returns a native Node.js Transform stream, not a WHATWG `WritableStream`; the API mismatch explains the runtime error. See the [csv-parse stream API](https://csv.js.org/parse/api/stream/). The request config used the public project anon JWT, so do not treat `verify_jwt` as owner authorization.
- The newer scenario's failure occurred after the file was fetched but before a successful importer response. Neither scenario's recorded run is a successful import confirmation. The canonical archive is nevertheless already imported and reconciled through the separate completed import workflow.

A read-only search of the Supabase invocation logs and Make run history for this 24-hour window found no successful execution of these two scenarios. This is not proof that no other caller or older workflow exists. Keep both scenarios inactive while reviewing dependencies; do not delete them or replay their runs.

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
