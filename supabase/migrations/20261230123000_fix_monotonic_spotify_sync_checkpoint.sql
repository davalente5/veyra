-- Keep the Spotify Recently Played checkpoint monotonic.
-- Late-arriving inserts must never move the saved cursor backwards. The one-time
-- reconciliation advances an existing stale checkpoint to the newest event
-- already stored, without changing listening_events or its deduplication keys.

CREATE OR REPLACE FUNCTION public.track_veyra_recent_played_state()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog
AS $function$
BEGIN
  IF NEW.source = 'spotify_recently_played' THEN
    INSERT INTO public.flowforge_sync_state(state_key, state_value, updated_at)
    VALUES (
      'spotify_recently_played',
      pg_catalog.jsonb_build_object(
        'last_event_key', NEW.event_key,
        'last_played_at', NEW.played_at,
        'last_ingested_at', pg_catalog.now(),
        'captured_events', 1
      ),
      pg_catalog.now()
    )
    ON CONFLICT (state_key) DO UPDATE
      SET state_value =
        COALESCE(public.flowforge_sync_state.state_value, '{}'::jsonb)
        || pg_catalog.jsonb_build_object(
          'last_event_key',
          CASE
            WHEN NEW.played_at >= COALESCE(
              NULLIF(public.flowforge_sync_state.state_value->>'last_played_at', '')::timestamptz,
              '-infinity'::timestamptz
            )
            THEN NEW.event_key
            ELSE COALESCE(
              public.flowforge_sync_state.state_value->>'last_event_key',
              NEW.event_key
            )
          END,
          'last_played_at',
          GREATEST(
            COALESCE(
              NULLIF(public.flowforge_sync_state.state_value->>'last_played_at', '')::timestamptz,
              NEW.played_at
            ),
            NEW.played_at
          ),
          'last_ingested_at', pg_catalog.now(),
          'captured_events',
          COALESCE(
            NULLIF(public.flowforge_sync_state.state_value->>'captured_events', '')::bigint,
            0
          ) + 1
        ),
        updated_at = pg_catalog.now();
  END IF;

  RETURN NEW;
END;
$function$;

-- Repair a checkpoint that was already moved backwards by an older insert-order
-- trigger. This only advances the cursor to the maximum recently-played timestamp
-- already present in listening_events; it does not invent or insert listening data.
DO $migration$
DECLARE
  v_latest_event_key text;
  v_latest_played_at timestamptz;
BEGIN
  SELECT event_key, played_at
    INTO v_latest_event_key, v_latest_played_at
  FROM public.listening_events
  WHERE source = 'spotify_recently_played'
  ORDER BY played_at DESC, id DESC
  LIMIT 1;

  IF FOUND THEN
    INSERT INTO public.flowforge_sync_state(state_key, state_value, updated_at)
    VALUES (
      'spotify_recently_played',
      pg_catalog.jsonb_build_object(
        'last_event_key', v_latest_event_key,
        'last_played_at', v_latest_played_at,
        'last_ingested_at', pg_catalog.now(),
        'captured_events', 0
      ),
      pg_catalog.now()
    )
    ON CONFLICT (state_key) DO UPDATE
      SET state_value =
        COALESCE(public.flowforge_sync_state.state_value, '{}'::jsonb)
        || pg_catalog.jsonb_build_object(
          'last_event_key',
          CASE
            WHEN v_latest_played_at >= COALESCE(
              NULLIF(public.flowforge_sync_state.state_value->>'last_played_at', '')::timestamptz,
              '-infinity'::timestamptz
            )
            THEN v_latest_event_key
            ELSE COALESCE(
              public.flowforge_sync_state.state_value->>'last_event_key',
              v_latest_event_key
            )
          END,
          'last_played_at',
          GREATEST(
            COALESCE(
              NULLIF(public.flowforge_sync_state.state_value->>'last_played_at', '')::timestamptz,
              v_latest_played_at
            ),
            v_latest_played_at
          )
        ),
        updated_at = pg_catalog.now()
    WHERE COALESCE(
      NULLIF(public.flowforge_sync_state.state_value->>'last_played_at', '')::timestamptz,
      '-infinity'::timestamptz
    ) < v_latest_played_at;
  END IF;
END;
$migration$;
