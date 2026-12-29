# Veyra implementation plan

## Phase 1: Establish a trustworthy data foundation
- Preserve the existing FlowForge Supabase project and current schema.
- Reconcile the prepared 263,511-row Extended Streaming History CSV against the source export before importing.
- Import in controlled batches, preserving raw events and the existing collision-safe event identity strategy.
- Reconcile source, accepted, duplicate, and rejected counts. Do not mark the import complete until totals and date coverage agree.

## Phase 2: Verify ongoing Spotify capture
- Run a controlled Recently Played capture and confirm the resulting rows in Supabase.
- Test duplicate delivery and confirm retries do not create duplicate events.
- Record sync runs, cursor/watermark state, failures, and last successful capture.
- Keep polling within free-plan limits; do not assume a successful Make run means rows were inserted.

## Phase 3: Build the private dashboard
- Use the existing Supabase database as the only data source.
- Add owner-only authentication before exposing personal listening data.
- Build coverage and sync-health views first, followed by daily/monthly, artist, and track analytics.
- Keep unknown-duration plays separate from known listening-time totals.

## Phase 4: Deploy and validate
- Select one free hosting target and connect it to this repository.
- Configure secrets only in the hosting provider's secure environment settings.
- Verify authentication, database access, analytics totals, and mobile layout in production.
- Document backup, restore, and operational checks.

## Safety constraints
- Never commit Spotify tokens, Supabase service-role keys, passwords, or other secrets.
- Do not weaken row-level security or expose private listening data publicly.
- Do not create a replacement database or enable Lovable Cloud Database.
- Avoid destructive schema changes and unverified bulk imports.
- Clearly distinguish implemented, tested, and pending work.

## Current blockers
- The historical import remains pending and must be completed and reconciled.
- Live capture still needs a confirmed Supabase insert test.
- The private dashboard and production deployment are not yet complete.
