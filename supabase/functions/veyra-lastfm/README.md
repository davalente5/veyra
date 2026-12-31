# veyra-lastfm (not deployed)
Needs: the Last.fm account connected to Spotify (Last.fm website > Settings > Applications),
a free API key (last.fm/api/account/create), and Supabase secrets `LASTFM_USER`, `LASTFM_API_KEY`.
Scheduler (owner approval first): same pattern and Vault secret as `veyra-capture`, every 10 minutes.
Unverified: whether Last.fm records Spotify repeat-one plays. Test that before relying on it.
